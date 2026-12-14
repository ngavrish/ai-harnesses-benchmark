import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { LOGIN_BLOCK as data } from '../testdata/loginBlock.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.js';
import { LoginPage } from './LoginPage.js';

type LoginBlockFixtures = Parameters<
  Parameters<typeof import('../testdata/loginBlockFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" кейса AA-900023-001: десять неверных паролей блокируют логин,
 * письма о блокировке пользователю и администратору, статус в админке и вход другим логином.
 */
export class LoginBlockPage extends LoginPage {
  private readonly contexts: BrowserContext[] = [];
  private account?: LoginBlockAccountPage;
  private adminLogin?: LoginPage;
  private caseEmail = '';
  private lastClickAt = 0;

  /**
   * Связывает страницу входа с браузером (отдельные профили подготовки и администратора).
   * @param page Браузерная страница теста (чистый профиль).
   * @param request HTTP-контекст Playwright для API входа.
   * @param browser Браузер для отдельных профилей.
   */
  constructor(
    page: Page,
    private readonly request: APIRequestContext,
    private readonly browser: Browser,
  ) {
    super(page, new URL(data.routes.login, data.credentials.baseUrl).href);
  }

  /**
   * Email кейса, выбранный в Preconditions.
   * @returns Адрес логина кейса.
   */
  get email(): string {
    return this.caseEmail;
  }

  /**
   * Логин кейса в отдельном профиле (подготовка, письма, разблокировка).
   * @returns Объект подготовки логина.
   */
  get caseAccount(): LoginBlockAccountPage {
    if (!this.account) throw new Error('Логин кейса не подготовлен');
    return this.account;
  }

  /**
   * Находит заголовок публичной страницы ("LOG IN TO EZ LYNK", "Your login is temporarily blocked").
   * @returns Локатор заголовка.
   */
  get pageHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит онбординг-страницу выбора портала.
   * @returns Локатор компонента выбора портала.
   */
  get onboarding(): Locator {
    return this.page.locator('app-mode-selector');
  }

  /**
   * Находит кнопку "Log out" на онбординг-странице.
   * @returns Локатор кнопки выхода.
   */
  get logOutButton(): Locator {
    return this.onboarding.locator('app-button-icon').filter({ hasText: data.logOutButton });
  }

  /**
   * Находит значение "Status" пользователя в глобальном поиске админки.
   * @returns Локатор значения статуса.
   */
  get adminUserStatus(): Locator {
    if (!this.adminLogin) throw new Error('Админка не открыта');
    return this.adminLogin.page
      .locator('.global-search-list__info-item')
      .filter({
        has: this.adminLogin.page.locator('.global-search-list__info-label', {
          hasText: /^\s*Status\s*$/,
        }),
      })
      .locator('app-admin-company-status-dropdown .content');
  }

  /**
   * Preconditions: готовит логин кейса в отдельном профиле и открывает страницу входа в чистом профиле.
   */
  async prepareCase(): Promise<void> {
    const context = await this.browser.newContext();
    this.contexts.push(context);
    this.account = new LoginBlockAccountPage(await context.newPage(), this.request);
    this.caseEmail = await this.account.prepareCase();
    await this.openLoginPage();
  }

  /**
   * Открывает страницу "LOG IN TO EZ LYNK" и ждёт поле Email.
   */
  async openLoginPage(): Promise<void> {
    await test.step(`Открыть страницу входа [адрес=${this.url}]`, async () => {
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Шаги "Email", "Password", "Log in": заполняет форму и нажимает кнопку не раньше 300 мс после
   * загрузки страницы и прошлого нажатия (иначе app-button теряет клик), ждёт ответ входа.
   * @param login Страница входа.
   * @param email Email.
   * @param password Пароль.
   */
  async submitLoginForm(login: LoginPage, email: string, password: string): Promise<void> {
    await login.fill(login.emailInput, email, { sensitive: true });
    await login.fill(login.passwordInput, password, { sensitive: true });
    const notBefore = login === this ? this.lastClickAt + data.buttonClickDelayMs : 0;
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await login.page.waitForFunction(
        ([delayMs, time]) =>
          performance.now() >= delayMs && performance.timeOrigin + performance.now() >= time,
        [data.buttonClickDelayMs, notBefore] as const,
      );
    });
    const response = login.waitForResponse(login.page, (r) => r.url().includes(data.api.login));
    await login.click(login.logInButton);
    if (login === this) this.lastClickAt = Date.now();
    await response;
  }

  /**
   * Читает HTTP-статус GET /api/web-application/operation/info в профиле теста.
   * @returns true, если аутентифицированная сессия есть.
   */
  readSessionActive(): Promise<boolean> {
    return test.step(`Прочитать сессию профиля [запрос=${data.api.info}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.info, data.credentials.baseUrl).href,
      );
      return response.ok();
    });
  }

  /**
   * Открывает (или обновляет) глобальный поиск админки по Email кейса в отдельном профиле администратора.
   */
  async openAdminUserSearch(): Promise<void> {
    if (!this.adminLogin) {
      const context = await this.browser.newContext();
      this.contexts.push(context);
      this.adminLogin = new LoginPage(await context.newPage(), this.url);
      const admin = this.adminLogin;
      await test.step(`Выполнить вход в админку [адрес=${this.url}]`, async () => {
        await admin.page.goto(this.url, { timeout: data.pageTimeoutMs });
        await this.submitLoginForm(admin, data.admin.email, data.admin.password);
        await admin.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
          timeout: data.pageTimeoutMs,
          waitUntil: 'commit',
        });
      });
    }
    const admin = this.adminLogin;
    const searchUrl = new URL(data.routes.adminSearch, data.credentials.baseUrl);
    searchUrl.searchParams.set('query', this.caseEmail);
    await test.step(`Открыть поиск пользователя в админке [адрес=${data.routes.adminSearch}]`, async () => {
      await admin.page.goto(searchUrl.href, { timeout: data.pageTimeoutMs });
      await this.adminUserStatus.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Читает статус пользователя кейса в глобальном поиске админки.
   * @returns Текст статуса.
   */
  async readAdminStatus(): Promise<string> {
    await this.openAdminUserSearch();
    return (await this.adminUserStatus.innerText()).trim();
  }

  /**
   * Проверяет блокировку после попытки входа: страница "Your login is temporarily blocked",
   * статус "Blocked" в админке и отсутствие аутентифицированной сессии.
   * @param expectedResult Пункт Expected results.
   */
  async checkBlockedLogin(expectedResult: string): Promise<void> {
    await this.checkUrl(this.page, data.routes.locked, {}, expectedResult);
    await this.checkText(this.pageHeader, data.lockedHeader, expectedResult);
    await this.openAdminUserSearch();
    await this.checkText(this.adminUserStatus, data.blockedStatus, expectedResult);
    await this.checkEqual(
      await this.readSessionActive(),
      false,
      'Аутентифицированная сессия логина кейса',
      expectedResult,
    );
  }

  /**
   * Cleanup: выход из TECH_A, "Unblock login" из последнего письма о блокировке,
   * удаление писем о блокировке и писем подтверждения, закрытие отдельных профилей.
   */
  async cleanUp(): Promise<void> {
    await test.step(`Нажать кнопку выхода из аккаунта [кнопка=${data.logOutButton}]`, async () => {
      if (await this.onboarding.isVisible()) {
        await this.click(this.logOutButton);
        await expect(this.page).toHaveURL(new RegExp(data.routes.login), {
          timeout: data.pageTimeoutMs,
        });
      }
    });
    try {
      if (this.account && this.caseEmail) {
        await this.account.openUnblockLink(this.caseEmail);
        await this.account.deleteBlockMails(this.caseEmail);
      }
      await this.account?.deleteConfirmMails();
    } finally {
      for (const context of this.contexts) await context.close();
    }
  }

  /**
   * Сценарий AA-900023-001: десять неверных паролей блокируют логин и все его аккаунты,
   * повторные попытки снова открывают страницу блокировки и отправляют письма, другой логин входит.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLoginBlock({
    loginBlockPage: login,
    expectedResult,
  }: LoginBlockFixtures): Promise<void> {
    const account = login.caseAccount;
    const { password, otherEmail, otherPassword } = data.credentials;
    const statusBefore = await login.readAdminStatus();
    await login.checkText(login.pageHeader, data.loginHeader);

    // Шаги 1–3: первая попытка с неверным паролем.
    await login.submitLoginForm(login, login.email, data.wrongPassword);
    await login.checkVisibility(login.emailError.errorIconImage, data.expected.errorIcon);

    // Шаг 4: круглая иконка (!) в поле "Email".
    await login.click(login.emailError.errorIconImage);
    await login.checkText(login.emailError.errorTipContent, data.errorTip, data.expected.errorTip);

    // Шаг 5: попытки 2–10.
    for (let attempt = 2; attempt <= data.failedAttempts; attempt++)
      await login.submitLoginForm(login, login.email, data.wrongPassword);
    await login.checkUrl(login.page, data.routes.locked, {}, data.expected.lockedPage);
    await login.checkText(login.pageHeader, data.lockedHeader, data.expected.lockedPage);
    await login.checkPattern(
      statusBefore,
      data.activeStatus,
      'Статус пользователя в админке до попыток',
      data.expected.blockedStatus,
    );
    await login.openAdminUserSearch();
    await login.checkText(login.adminUserStatus, data.blockedStatus, data.expected.blockedStatus);
    await login.checkEqual(
      await login.readSessionActive(),
      false,
      'Аутентифицированная сессия логина кейса',
      data.expected.noSession,
    );

    // Шаг 6: письма пользователю.
    const userMails = await account.waitForMails(account.getUserMailFilter(login.email), 1);
    await login.checkMinimum(
      userMails.length,
      1,
      `Число писем "${data.mail.userSubject}" на Email кейса`,
      data.expected.userMail,
    );
    await login.checkContains(
      account.readMailButtons(userMails[0]),
      data.mail.unblockButton,
      `Кнопки письма "${data.mail.userSubject}"`,
      data.expected.unblockButton,
    );

    // Шаг 7: почтовый ящик администратора.
    const adminMails = await account.waitForMails(account.getAdminMailFilter(login.email), 1);
    await login.checkMinimum(
      adminMails.length,
      1,
      `Число писем "<Email>${data.mail.adminSubjectSuffix}"`,
      data.expected.adminMail,
    );

    // Шаги 8–11: неверный пароль при статусе "Blocked".
    await login.openLoginPage();
    await login.submitLoginForm(login, login.email, data.wrongPassword);
    await login.checkBlockedLogin(data.expected.wrongPasswordBlocked);

    // Шаги 12–15: правильный пароль при статусе "Blocked".
    await login.openLoginPage();
    await login.submitLoginForm(login, login.email, password);
    await login.checkBlockedLogin(data.expected.rightPasswordBlocked);

    // Шаг 16: новые письма пользователю после попыток 11 и 15.
    const repeatedUserMails = await account.waitForMails(
      account.getUserMailFilter(login.email),
      userMails.length + 2,
    );
    await login.checkMinimum(
      repeatedUserMails.length,
      userMails.length + 2,
      `Число писем "${data.mail.userSubject}" после двух попыток`,
      data.expected.repeatedUserMails,
    );
    await login.checkContains(
      account.readMailButtons(repeatedUserMails[0]),
      data.mail.unblockButton,
      `Кнопки последнего письма "${data.mail.userSubject}"`,
      data.expected.repeatedUserMails,
    );

    // Шаг 17: новые письма администратору после попыток 11 и 15.
    const repeatedAdminMails = await account.waitForMails(
      account.getAdminMailFilter(login.email),
      adminMails.length + 2,
    );
    await login.checkMinimum(
      repeatedAdminMails.length,
      adminMails.length + 2,
      `Число писем "<Email>${data.mail.adminSubjectSuffix}" после двух попыток`,
      data.expected.repeatedAdminMails,
    );

    // Шаги 18–21: логин с аккаунтом техника и гостевым флит-менеджером.
    await login.openLoginPage();
    await login.submitLoginForm(login, login.email, password);
    await login.checkUrl(login.page, data.routes.locked, {}, data.expected.linkedAccountBlocked);
    await login.checkText(login.pageHeader, data.lockedHeader, data.expected.linkedAccountBlocked);
    await login.checkEqual(
      await login.readSessionActive(),
      false,
      'Аутентифицированная сессия логина кейса',
      data.expected.linkedAccountBlocked,
    );

    // Шаги 22–25: другой незаблокированный логин.
    await login.openLoginPage();
    await login.submitLoginForm(login, otherEmail, otherPassword);
    await login.checkUrl(login.page, data.routes.onboarding, {}, expectedResult);
    await login.checkVisibility(login.onboarding, expectedResult);
    await login.checkElementCount(
      login.pageHeader.filter({ hasText: data.lockedHeader }),
      0,
      expectedResult,
    );
  }
}
