import { request, test, type Locator, type Page } from '@playwright/test';
import { LoginApiClient, LoginApiError } from '../api/LoginApiClient.js';
import { RESET_UNCONFIRMED_LOGIN as data } from '../testdata/resetUnconfirmedLogin.js';
import { ResetPasswordNewPage } from './ResetPasswordNewPage.js';

type ResetUnconfirmedLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/resetUnconfirmedLoginFixtures.js').test>[2]
>[0];

/**
 * Сброс пароля неподтверждённого логина (AA-900079-001).
 * Preconditions регистрируют адрес кейса на "Create a login" без нажатия "Confirm login" и открывают
 * "LOG IN TO EZ LYNK"; сценарий проходит "Forgot your password?" → письмо "Reset Password" → "here" → "Reset"
 * и вход с новым паролем. Cleanup выходит из аккаунта и удаляет письма кейса; подтверждение не откатывается.
 */
export class ResetUnconfirmedLoginPage extends ResetPasswordNewPage {
  /** Адрес кейса +aa900079[-N] с меткой прогона. */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Связывает страницу кейса с браузером и адресом стенда.
   * @param page Страница теста.
   * @param siteUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(page: Page, siteUrl: string) {
    super(page, siteUrl);
  }

  /**
   * Находит ссылку "Forgot your password?" страницы "LOG IN TO EZ LYNK".
   * @returns Локатор ссылки.
   */
  get forgotPasswordLink(): Locator {
    return this.page.getByRole('link', { name: data.texts.forgotLink, exact: true });
  }

  /**
   * Находит кнопку "Log out" страницы выбора портала, куда входит пользователь без аккаунтов.
   * @returns Локатор кнопки.
   */
  get portalLogOutButton(): Locator {
    return this.page
      .locator('app-mode-selector app-button-icon')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Preconditions: зарегистрированный, но не подтверждённый логин кейса и открытая страница "LOG IN TO EZ LYNK".
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectUnconfirmedEmail();
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.checkTitle(
      this.page,
      data.texts.loginTitle,
      'Стартовая страница "LOG IN TO EZ LYNK"',
    );
  }

  /**
   * Перебирает адреса кейса: свободный регистрирует на "Create a login" и возвращает первый,
   * вход в который отклоняется как неподтверждённый (401.0.6).
   * @returns Email неподтверждённого логина кейса.
   */
  async selectUnconfirmedEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = this.buildCaseEmail(attempt);
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        // Регистрация присылает письмо "Confirm your EZ LYNK login": Cleanup удалит его, не открывая.
        this.mailRecipients.add(email);
        await this.registerEmail(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.unconfirmed) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес кейса №${attempt} пропущен: код входа ${code}`,
      });
    }
    throw new Error(`Нет неподтверждённого адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Выполняет вход Email кейса через API в отдельном HTTP-контексте, не затрагивая сессию браузера теста.
   * @param password Пароль входа.
   * @returns Код ошибки ответа POST /api/account/login либо OK.
   */
  async readIsolatedLoginCode(password: string): Promise<string> {
    return test.step(`Выполнить вход в отдельном контексте [запрос=${data.loginRequestPath}]`, async () => {
      const context = await request.newContext();
      try {
        const response = await new LoginApiClient(context, data.readEnv('WEB_BASE_URL')).submit({
          email: this.email,
          password,
        });
        if (response.ok()) return data.loginCodes.ok;
        return LoginApiError.parse(await response.json()).error;
      } finally {
        await context.dispose();
      }
    });
  }

  /**
   * Запрашивает данные пользователя с cookies браузера теста: ответ 200 даёт только аутентифицированная сессия.
   * @returns HTTP-код ответа.
   */
  async readSessionStatus(): Promise<number> {
    return test.step(`Прочитать данные сессии [запрос=${data.sessionRequest.path}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.sessionRequest.path, data.readEnv('WEB_BASE_URL')).href,
      );
      return response.status();
    });
  }

  /**
   * Cleanup: выход из аккаунта ("Log out" страницы выбора портала, иначе сбросом cookies сессии),
   * закрытие вкладок письма и формы, удаление писем "Reset Password" и "Confirm your EZ LYNK login" кейса.
   * Пароль не возвращается: адрес кейса новый в каждом прогоне, подтверждение по кейсу не откатывается.
   */
  override async cleanCase(): Promise<void> {
    try {
      if (!this.page.isClosed()) await this.logOut();
    } finally {
      this.passwordChanged = false;
      await super.cleanCase();
    }
  }

  /** Выходит из аккаунта кнопкой "Log out" страницы выбора портала либо сбросом cookies сессии. */
  async logOut(): Promise<void> {
    const onPortal = await this.portalLogOutButton.waitFor({ timeout: data.logOutWaitMs }).then(
      () => true,
      () => false,
    );
    if (onPortal) {
      await this.click(this.portalLogOutButton);
      await this.waitForRoute(data.routes.login);
      return;
    }
    await test.step(`Очистить cookies сессии браузера [адрес=${this.page.url()}]`, () =>
      this.page.context().clearCookies());
  }

  /**
   * Сценарий AA-900079-001: неподтверждённый пользователь сбрасывает пароль по письму "Reset Password",
   * логин становится подтверждённым, вход с новым паролем создаёт аутентифицированную сессию.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkResetUnconfirmedLogin({
    resetUnconfirmedLoginPage: reset,
    expectedResult,
  }: ResetUnconfirmedLoginFixtures): Promise<void> {
    const newPassword = data.readEnv('TEST_PASSWORD_NEW');
    // Шаг 1: ссылка "Forgot your password?".
    await reset.click(reset.forgotPasswordLink);
    await reset.waitForRoute(data.routes.forgotPassword);
    // Шаги 2–3: Email в поле формы и "Send"; письмо "Reset Password" ищется в ящике по IMAP.
    await reset.submitForgotEmail();
    await reset.checkTitle(
      reset.page,
      data.texts.forgotConfirmationTitle,
      'Страница после нажатия "Send"',
      data.expected.forgotConfirmation,
    );
    await reset.checkPattern(
      reset.resetMail?.subject,
      data.resetMailSubject,
      'Тема нового письма на Email кейса',
      data.expected.forgotConfirmation,
    );
    // Шаги 4–5: письмо "Reset Password" и ссылка "here".
    await reset.openResetMail();
    await reset.openHereLink();
    await reset.checkText(
      reset.resetHeader,
      reset.buildHeaderPattern(reset.email),
      data.expected.resetHeader,
    );
    // Шаги 6–8: новый пароль в "Enter password" и "Confirm password", "Reset".
    await reset.fillNewPassword(newPassword);
    await reset.submitReset();
    await reset.checkTitle(
      reset.readResetForm(),
      data.texts.resetPageTitle,
      'Страница после нажатия "Reset"',
      data.expected.resetPage,
    );
    await reset.checkEqual(
      await reset.readIsolatedLoginCode(newPassword),
      data.loginCodes.ok,
      'Код входа с новым паролем (не "логин не подтверждён")',
      data.expected.passwordChanged,
    );
    await reset.checkEqual(
      await reset.readIsolatedLoginCode(data.readEnv('TEST_PASSWORD')),
      data.loginCodes.unknownEmail,
      'Код входа со старым паролем',
      data.expected.passwordChanged,
    );
    // Шаги 9–12: страница "LOG IN TO EZ LYNK", Email, новый пароль, "Log in".
    await reset.checkEqual(
      await reset.submitLogin(reset.email, newPassword),
      data.loginCodes.ok,
      'Код входа через форму с новым паролем',
      data.expected.session,
    );
    await reset.checkUrl(reset.page, data.authenticatedUrl, {}, data.expected.session);
    await reset.checkEqual(
      await reset.readSessionStatus(),
      data.sessionOkStatus,
      `Код ответа ${data.sessionRequest.path} с cookies браузера`,
      expectedResult,
    );
  }
}
