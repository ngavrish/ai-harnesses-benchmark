import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { FIRST_LOGIN_ONBOARDING as data } from '../testdata/firstLoginOnboarding.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.js';
import { WebPageObject } from './WebPageObject.js';

type FirstLoginOnboardingFixtures = Parameters<
  Parameters<typeof import('../testdata/firstLoginOnboardingFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" и онбординг-страница выбора портала кейса AA-900013-001.
 * Логин кейса регистрируется и подтверждается в отдельном профиле браузера (Preconditions).
 */
export class FirstLoginOnboardingPage extends WebPageObject {
  private caseEmail = '';
  private registration: LoginBlockAccountPage | undefined;

  /**
   * Связывает объект страницы с чистым профилем браузера теста.
   * @param page Страница теста, в профиле которой логин кейса не авторизовывался.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Email кейса, зарегистрированный в Preconditions.
   * @returns Адрес логина.
   */
  get email(): string {
    return this.caseEmail;
  }

  /**
   * Находит заголовок публичной страницы ("LOG IN TO EZ LYNK").
   * @returns Локатор заголовка.
   */
  get pageHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит поле "Email" формы входа.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.page.locator('form input[name="email"]');
  }

  /**
   * Находит поле "Password" формы входа.
   * @returns Локатор поля.
   */
  get passwordInput(): Locator {
    return this.page.locator('form input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.logInButton });
  }

  /**
   * Находит блок выбора портала онбординг-страницы.
   * @returns Локатор блока.
   */
  get modeSelector(): Locator {
    return this.page.locator('app-mode-selector');
  }

  /**
   * Находит кнопку "Access now" блока портала онбординг-страницы.
   * @param portal Название портала (TECHNICIAN, FLEET MANAGER).
   * @returns Локатор кнопки.
   */
  getPortalAccessButton(portal: string): Locator {
    return this.modeSelector
      .locator('[class*="mode-"]')
      .filter({ hasText: new RegExp(portal, 'i') })
      .locator('app-button-icon:visible')
      .filter({ hasText: data.accessNow })
      .first();
  }

  /**
   * Находит кнопку "Log out" онбординг-страницы.
   * @returns Локатор кнопки.
   */
  get logOutButton(): Locator {
    return this.modeSelector.locator('app-button-icon').filter({ hasText: data.logOutButton });
  }

  /** Метка кейса в Email; подклассы других кейсов задают свою. */
  protected readonly emailTag: string = 'aa900013';

  /**
   * Preconditions: в отдельном профиле браузера регистрирует логин кейса на "Create a login",
   * подтверждает его кнопкой "Confirm login" письма и закрывает профиль; затем в профиле теста
   * открывает "LOG IN TO EZ LYNK" без авторизации.
   * @param browser Браузер для отдельного профиля регистрации.
   * @param attempt Номер попытки теста в воркере (repeat-each и retry): у каждой свой логин.
   */
  async prepareCase(browser: Browser, attempt: number): Promise<void> {
    this.caseEmail = data.buildCaseEmail(attempt, this.emailTag);
    const context = await browser.newContext();
    try {
      const registration = new LoginBlockAccountPage(await context.newPage(), context.request);
      this.registration = registration;
      const code =
        await test.step(`Прочитать состояние логина кейса [попытка=${attempt}, ожидается=${data.unregisteredLoginError}]`, () =>
          registration.readLoginErrorCode(this.caseEmail));
      if (code !== data.unregisteredLoginError)
        throw new Error(`Логин кейса уже существует (ответ входа ${code}); нужен новый адрес`);
      await registration.registerAndConfirm(this.caseEmail);
    } finally {
      await context.close();
    }
    await test.step(`Открыть страницу входа [адрес=${data.routes.login}]`, async () => {
      await this.page.context().clearCookies();
      await this.page.goto(new URL(data.routes.login, data.credentials.baseUrl).href, {
        timeout: data.pageTimeoutMs,
      });
      await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Cleanup: нажимает "Log out" на онбординг-странице, дожидается страницы входа и удаляет из ящика
   * письма подтверждения логина кейса.
   */
  async cleanUpCase(): Promise<void> {
    await test.step(`Нажать выход из аккаунта [кнопка=${data.logOutButton}]`, async () => {
      if (data.routes.onboarding.test(this.page.url())) {
        await this.logOutButton.waitFor({ timeout: data.pageTimeoutMs });
        await this.click(this.logOutButton);
        await this.page.waitForURL(data.routes.loginPattern, { timeout: data.pageTimeoutMs });
      }
      await this.page.context().clearCookies();
    });
    await this.registration?.deleteConfirmMails();
  }

  /**
   * Сценарий AA-900013-001: ввод Email и Password подтверждённого логина и "Log in" в профиле
   * браузера, где логин не авторизовывался, открывает онбординг-страницу выбора портала.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFirstLoginOnboarding({
    firstLoginOnboardingPage: login,
    expectedResult,
  }: FirstLoginOnboardingFixtures): Promise<void> {
    // Шаг 1: Email.
    await login.fill(login.emailInput, login.email, { sensitive: true });
    await login.checkText(login.pageHeader, data.loginHeader, data.expected.loginForm);
    await login.checkVisibility(
      [login.emailInput, login.passwordInput, login.logInButton],
      data.expected.loginForm,
    );

    // Шаг 2: Password.
    await login.fill(login.passwordInput, data.credentials.password, { sensitive: true });

    // Шаг 3: Log in (app-button теряет клик раньше 300 мс после загрузки страницы).
    await login.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    await login.click(login.logInButton);
    await test.step(`Дождаться перехода в портал [путь=${data.routes.portal}]`, () =>
      login.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.pageTimeoutMs,
        waitUntil: 'commit',
      }));
    await login.checkUrl(login.page, data.routes.onboarding, {}, data.expected.onboarding);
    await login.checkTitle(
      login.page,
      data.onboardingTitle,
      'Заголовок онбординг-страницы',
      data.expected.onboarding,
    );
    await login.checkVisibility(
      data.portals.map((portal) => login.getPortalAccessButton(portal)),
      expectedResult,
    );
  }
}
