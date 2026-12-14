import { expect, test, type Browser, type BrowserContext, type Locator } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w2.w7.js';
import { LOGIN_UNBLOCK as data } from '../testdata/loginUnblock.w7.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.w7.js';
import { LoginPage } from './LoginPage.w7-1.js';

type LoginUnblockFixtures = Parameters<
  Parameters<typeof import('../testdata/loginUnblockFixtures.w7.js').test>[2]
>[0];

/**
 * Страница входа и портал техника кейса AA-900025-001 в браузере теста.
 * Preconditions: подтверждённый техник выбрал портал техника ("Access now" в TECHNICIAN), вышел через меню
 * пользователя (cookie SignHistory сохраняется) и заблокирован десятью неверными паролями. Сценарий читает
 * последнее письмо о блокировке по IMAP, открывает ссылку "Unblock login", проверяет статус в админке
 * и входит снова. Cleanup: выход, удаление писем о блокировке и подтверждения.
 */
export class LoginUnblockPage extends LoginBlockAccountPage {
  caseEmail = '';
  private adminContext?: BrowserContext;
  private adminLogin?: LoginPage;
  /** Ключи "папка:uid" писем о блокировке, оставшихся в ящике до этой блокировки. */
  private readonly staleMailKeys = new Set<string>();

  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Неверный пароль Preconditions, которым логин блокируется; наследники подставляют свой.
   * @returns Неверный пароль кейса.
   */
  get wrongPassword(): string {
    return data.wrongPassword;
  }

  /**
   * Находит заголовок публичной страницы ("LOG IN TO EZ LYNK", "Your login is temporarily blocked").
   * @returns Локатор заголовка.
   */
  get pageHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит заголовок портала в шапке (" technician | <Name displayed> ").
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит список страницы "Customers".
   * @returns Локатор списка.
   */
  get customersList(): Locator {
    return this.page.locator('app-customers-list');
  }

  /**
   * Находит шапку меню пользователя портала.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" открытого меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu a, app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений (перекрывает шапку справа).
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит значение "Status" пользователя в глобальном поиске админки.
   * @returns Локатор значения статуса.
   */
  get adminUserStatus(): Locator {
    if (!this.adminLogin) throw new Error('Админка не открыта');
    const admin = this.adminLogin.page;
    return admin
      .locator('.global-search-list__info-item')
      .filter({
        has: admin.locator('.global-search-list__info-label', { hasText: data.texts.statusLabel }),
      })
      .locator('app-admin-company-status-dropdown .content');
  }

  /**
   * Preconditions: подтверждённый техник кейса выбрал портал техника в браузере теста, вышел через
   * меню пользователя и заблокирован десятью неверными паролями; статус в админке — "Blocked".
   * @param browser Браузер для отдельного профиля администратора.
   */
  async prepareUnblockCase(browser: Browser): Promise<void> {
    this.caseEmail = await this.selectCaseEmail();
    await this.submitLogin(this.caseEmail);
    await this.openTechnicianPortal();
    if (!(await this.readAccountRoles()).includes('technician')) {
      await this.createTechnicianAccount(this.caseEmail);
      await this.openTechnicianPortal();
    }
    // Выход без clearCookies: cookie SignHistory хранит выбранный портал для повторного входа.
    await this.logOutThroughUserMenu();
    await this.deleteBlockMails(this.caseEmail);
    await this.rememberStaleBlockMails();
    await this.submitWrongPasswords();
    await this.openAdminProfile(browser);
    await this.openAdminUserSearch();
    await expect(this.adminUserStatus).toHaveText(data.texts.blocked, {
      timeout: data.pageTimeoutMs,
    });
  }

  /**
   * Создаёт отдельный профиль браузера администратора для чтения статуса пользователя.
   * @param browser Браузер теста.
   */
  async openAdminProfile(browser: Browser): Promise<void> {
    this.adminContext = await browser.newContext();
    this.adminLogin = new LoginPage(
      await this.adminContext.newPage(),
      new URL(data.routes.login, data.credentials.baseUrl).href,
    );
  }

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /** Запоминает письма о блокировке Email кейса, которые остались в ящике после очистки. */
  async rememberStaleBlockMails(): Promise<void> {
    await test.step(`Запомнить старые письма в ящике [тема=${data.texts.blockMailSubject}]`, async () => {
      await expect(async () => {
        for (const mail of await this.inbox.findMails(this.getUserMailFilter(this.caseEmail)))
          this.staleMailKeys.add(`${mail.folder}:${mail.uid}`);
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /** Открывает страницу "LOG IN TO EZ LYNK" и ждёт поле Email. */
  async openLoginPage(): Promise<void> {
    await test.step(`Открыть страницу входа [путь=${data.routes.login}]`, async () => {
      await this.page.goto(new URL(data.routes.login, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await this.loginEmailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /** Ждёт задержку app-button после загрузки страницы: более ранний клик теряется. */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Вводит неверный пароль кейса десять раз подряд без очистки cookie и ждёт страницу блокировки.
   */
  async submitWrongPasswords(): Promise<void> {
    for (let attempt = 1; attempt <= data.failedAttempts; attempt++) {
      await this.openLoginPage();
      await this.fill(this.loginEmailInput, this.caseEmail, { sensitive: true });
      await this.fill(this.loginPasswordInput, this.wrongPassword, { sensitive: true });
      await this.waitForClickDelay();
      const response = this.waitForResponse(this.page, (r) => r.url().includes(data.api.login));
      await this.click(this.logInButton);
      await response;
    }
    await test.step(`Дождаться страницы блокировки [путь=${data.routes.locked}]`, async () => {
      await this.page.waitForURL(data.routes.locked, { timeout: data.pageTimeoutMs });
      await expect(this.pageHeader).toHaveText(data.texts.lockedHeader, {
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /**
   * Входит в админку (при отсутствии сессии) и открывает глобальный поиск по Email кейса.
   */
  async openAdminUserSearch(): Promise<void> {
    if (!this.adminLogin) throw new Error('Профиль администратора не создан');
    const admin = this.adminLogin;
    const searchUrl = new URL(data.routes.adminSearch, data.credentials.baseUrl);
    searchUrl.searchParams.set('query', this.caseEmail);
    await test.step(`Открыть поиск пользователя в админке [путь=${data.routes.adminSearch}]`, async () => {
      await admin.page.goto(searchUrl.href, { timeout: data.pageTimeoutMs });
      // Без сессии SPA уводит на страницу входа уже после загрузки: ждём поле Email или статус.
      await expect(admin.emailInput.or(this.adminUserStatus)).toBeVisible({
        timeout: data.pageTimeoutMs,
      });
      if (await admin.emailInput.isVisible()) {
        await admin.fill(admin.emailInput, data.admin.email, { sensitive: true });
        await admin.fill(admin.passwordInput, data.admin.password, { sensitive: true });
        await admin.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
        await admin.click(admin.logInButton);
        await admin.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
          timeout: data.pageTimeoutMs,
        });
        await admin.page.goto(searchUrl.href, { timeout: data.pageTimeoutMs });
      }
      await this.adminUserStatus.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Читает статус пользователя в админке; сбой загрузки возвращает его текст, чтобы опрос продолжился.
   * @returns Текст статуса или описание ошибки.
   */
  async readAdminStatus(): Promise<string> {
    try {
      await this.openAdminUserSearch();
      return (await this.adminUserStatus.innerText()).trim();
    } catch (error) {
      return `error: ${String(error).slice(0, 200)}`;
    }
  }

  /**
   * Шаг 1: ждёт новое письмо "Your login is temporarily blocked" на Email кейса и возвращает последнее.
   * @returns Последнее письмо этой блокировки или undefined, если письмо не пришло.
   */
  readLatestBlockMail(): Promise<MailMessage | undefined> {
    return test.step(`Открыть последнее письмо в ящике [тема=${data.texts.blockMailSubject}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              mails = (await this.inbox.findMails(this.getUserMailFilter(this.caseEmail))).filter(
                (mail) => !this.staleMailKeys.has(`${mail.folder}:${mail.uid}`),
              );
            } catch (error) {
              lastError = String(error);
            }
            return mails.length;
          },
          { timeout: data.mailWaitMs, intervals: [data.mailPollIntervalMs] },
        )
        .toBeGreaterThan(0)
        .catch(async () => {
          // Отсутствие письма фиксирует проверка 1.1; здесь сохраняем ошибку IMAP.
          if (lastError) await test.info().attach('IMAP error', { body: lastError });
        });
      return [...mails].sort((a, b) => b.uid - a.uid)[0];
    });
  }

  /**
   * Шаг 2: открывает в браузере теста ссылку кнопки "Unblock login" письма.
   * @param mail Письмо о блокировке.
   */
  async clickMailUnblockButton(mail: MailMessage | undefined): Promise<void> {
    if (!mail) throw new Error(`Письмо "${data.texts.blockMailSubject}" не найдено`);
    const link = this.readMailLink(mail, data.texts.unblockButton);
    await test.step(`Нажать кнопку письма [кнопка=${data.texts.unblockButton}]`, async () => {
      await this.page.goto(link, { timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Ждёт статус "Active" пользователя в админке; итог фиксирует проверка 2.1.
   * @returns Последний прочитанный статус.
   */
  waitForActiveStatus(): Promise<string> {
    return test.step(`Дождаться статуса пользователя в админке [ожидается=${data.texts.active}]`, async () => {
      let status = '';
      await expect
        .poll(
          async () => {
            status = await this.readAdminStatus();
            return data.texts.active.test(status);
          },
          { timeout: data.statusWaitMs, intervals: [data.statusPollIntervalMs] },
        )
        .toBe(true)
        .catch(() => undefined);
      return status;
    });
  }

  /**
   * Шаг 6: нажимает "Log in" после задержки app-button и ждёт портал.
   */
  async submitRelogin(): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.logInButton);
    await test.step(`Дождаться портала после входа [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /**
   * Открывает страницу "Customers" в новой вкладке профиля теста, как пользователь: с сессией открывается
   * портал (меню пользователя), без сессии приложение уводит на страницу входа. Вкладка затем закрывается.
   * @returns true, если аутентифицированная сессия есть.
   */
  readSessionActive(): Promise<boolean> {
    return test.step(`Прочитать сессию профиля в новой вкладке [путь=${data.routes.customersPage}]`, async () => {
      const tab = await this.page.context().newPage();
      try {
        await tab.goto(new URL(data.routes.customersPage, data.credentials.baseUrl).href, {
          timeout: data.pageTimeoutMs,
        });
        // Портал техника или страница выбора портала — сессия есть; поле Email формы входа — нет.
        const portal = tab.locator('app-user-profile-dropdown .header, app-mode-selector');
        const loginEmail = tab.locator('input[name="email"]');
        await expect(portal.or(loginEmail).first()).toBeVisible({ timeout: data.pageTimeoutMs });
        return !new URL(tab.url()).pathname.startsWith(data.routes.login);
      } finally {
        await tab.close();
      }
    });
  }

  /**
   * Cleanup: выход из аккаунта, удаление писем о блокировке и подтверждения, закрытие профиля
   * администратора. Сбой выхода записывается в аннотации.
   */
  async cleanUpUnblockCase(): Promise<void> {
    try {
      if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход не выполнен: ${String(error)}`,
      });
    }
    try {
      if (this.caseEmail) await this.deleteBlockMails(this.caseEmail);
      await this.deleteConfirmMails();
    } finally {
      await this.adminContext?.close();
    }
  }

  /**
   * Сценарий AA-900025-001: кнопка "Unblock login" в письме о блокировке возвращает статус "Active";
   * вход с правильным паролем создаёт сессию и открывает ранее выбранный портал техника и "Customers".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLoginUnblock({
    loginUnblockPage: login,
    expectedResult,
  }: LoginUnblockFixtures): Promise<void> {
    // Шаг 1: открыть последнее письмо о блокировке на Email кейса.
    const mail = await login.readLatestBlockMail();
    await login.checkContains(
      login.readMailButtons(mail),
      data.texts.unblockButton,
      `Кнопки письма "${data.texts.blockMailSubject}"`,
      data.expected.unblockButton,
    );

    // Шаг 2: нажать "Unblock login".
    await login.checkPattern(
      await login.readAdminStatus(),
      data.texts.blocked,
      'Статус пользователя в админке до нажатия',
      data.expected.statusActive,
    );
    await login.clickMailUnblockButton(mail);
    await login.checkPattern(
      await login.waitForActiveStatus(),
      data.texts.active,
      'Статус пользователя в админке после нажатия',
      data.expected.statusActive,
    );

    // Шаги 3–4: открыть страницу "LOG IN TO EZ LYNK" и ввести Email.
    await login.openLoginPage();
    await login.fill(login.loginEmailInput, login.caseEmail, { sensitive: true });
    await login.checkTextContains(
      login.pageHeader,
      data.texts.loginHeader,
      data.expected.loginForm,
    );
    await login.checkVisibility(
      [login.loginEmailInput, login.loginPasswordInput, login.logInButton],
      data.expected.loginForm,
    );

    // Шаги 5–6: ввести пароль и нажать "Log in".
    await login.fill(login.loginPasswordInput, data.credentials.password, { sensitive: true });
    await login.submitRelogin();
    await login.checkEqual(
      await login.readSessionActive(),
      true,
      'Аутентифицированная сессия логина кейса',
      data.expected.session,
    );
    await login.checkUrl(login.page, data.routes.customers, {}, expectedResult);
    await login.checkVisibility(login.customersList, expectedResult);
    await login.checkText(login.portalTitle, data.texts.technicianPortalTitle, expectedResult);
  }
}
