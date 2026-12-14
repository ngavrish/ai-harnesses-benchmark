import { test, type Locator, type Page, type Response } from '@playwright/test';
import { RESET_PASSWORD_NEW as data } from '../testdata/resetPasswordNew.w8.js';
import { ResetPasswordLinkPage } from './ResetPasswordLinkPage.w8.js';

type ResetPasswordNewFixtures = Parameters<
  Parameters<typeof import('../testdata/resetPasswordNewFixtures.w8.js').test>[2]
>[0];

/**
 * Форма "Reset password for <Email>" и установка нового пароля (AA-900073-001).
 * Preconditions: подтверждённый логин кейса, "Send" на странице "Forgot your password?",
 * письмо "Reset Password" по IMAP и открытая ссылкой "here" форма нового пароля.
 * Cleanup возвращает исходный пароль TEST_PASSWORD тем же путём сброса и удаляет письма кейса.
 */
export class ResetPasswordNewPage extends ResetPasswordLinkPage {
  /** Ответ стенда на нажатие "Reset" в шаге 3. */
  resetResponse: Response | undefined;

  /** Пароль логина мог смениться на TEST_PASSWORD_NEW: Cleanup должен вернуть исходный. */
  passwordChanged = false;

  /** Адрес кейса +aa900073[-N] с меткой прогона. */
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
   * Находит поле "Enter password" формы нового пароля.
   * @returns Локатор поля.
   */
  get enterPasswordInput(): Locator {
    return this.readResetForm().getByRole('textbox', {
      name: data.texts.enterPassword,
      exact: true,
    });
  }

  /**
   * Находит поле "Confirm password" формы нового пароля.
   * @returns Локатор поля.
   */
  get confirmPasswordInput(): Locator {
    return this.readResetForm().getByRole('textbox', {
      name: data.texts.confirmPassword,
      exact: true,
    });
  }

  /**
   * Находит кнопку "Reset" формы нового пароля.
   * @returns Локатор кнопки.
   */
  get resetButton(): Locator {
    return this.readResetForm().locator('app-button').filter({ hasText: data.texts.reset });
  }

  /**
   * Возвращает вкладку формы нового пароля, открытую ссылкой "here".
   * @returns Вкладка формы.
   */
  readResetForm(): Page {
    return this.readOpenedPage(this.resetPage, 'форма нового пароля');
  }

  /**
   * Preconditions: письмо "Reset Password" для подтверждённого логина кейса и открытая ссылкой "here"
   * страница "Reset password for <Email>".
   */
  async prepareCase(): Promise<void> {
    await this.restoreLeftPassword();
    await super.prepareCase();
    await this.openResetForm();
  }

  /** Открывает письмо "Reset Password", нажимает "here" и дожидается заголовка формы с Email кейса. */
  async openResetForm(): Promise<void> {
    await this.closeMailTabs();
    await this.openResetMail();
    await this.openHereLink();
    await this.checkText(this.resetHeader, this.buildHeaderPattern(this.email));
  }

  /** Закрывает вкладки письма и формы, открытые раньше. */
  async closeMailTabs(): Promise<void> {
    for (const tab of new Set([this.resetPage, this.mailPage]))
      if (tab && !tab.isClosed()) await tab.close();
    this.resetPage = undefined;
    this.mailPage = undefined;
  }

  /**
   * Подготовка повторного прогона в том же воркере: если прошлый Cleanup не вернул пароль
   * (вход с TEST_PASSWORD отклонён, с TEST_PASSWORD_NEW — успешен), сначала возвращает исходный пароль.
   */
  async restoreLeftPassword(): Promise<void> {
    const email = this.buildCaseEmail(1);
    if ((await this.submitLogin(email)) !== data.loginCodes.unknownEmail) return;
    const newPassword = data.readEnv('TEST_PASSWORD_NEW');
    if ((await this.submitLogin(email, newPassword)) !== data.loginCodes.ok) return;
    this.email = email;
    this.passwordChanged = true;
    await this.restorePassword();
  }

  /** Дожидается задержки app-button на вкладке формы: клик раньше 300 мс после загрузки теряется. */
  async waitForResetClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.readResetForm().waitForFunction(
        (ms) => performance.now() >= ms,
        data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Вводит пароль в оба поля формы (шаги 1 и 2 кейса).
   * @param password Вводимый пароль.
   */
  async fillNewPassword(password: string): Promise<void> {
    await this.fill(this.enterPasswordInput, password, { sensitive: true });
    await this.fill(this.confirmPasswordInput, password, { sensitive: true });
  }

  /** Нажимает "Reset" (шаг 3) и запоминает ответ стенда на запрос сброса пароля. */
  async submitReset(): Promise<void> {
    await this.waitForResetClickDelay();
    const response = this.waitForResponse(this.readResetForm(), (r: Response) =>
      this.isRequest(r, data.resetRequest),
    );
    // Пароль может смениться с момента отправки: Cleanup вернёт его даже при сбое ожидания ответа.
    this.passwordChanged = true;
    await this.click(this.resetButton);
    this.resetResponse = await response;
  }

  /**
   * Cleanup-часть: новое письмо "Reset Password", ссылка "here", TEST_PASSWORD в оба поля, "Reset"
   * и вход с исходным паролем.
   */
  async restorePassword(): Promise<void> {
    await this.requestResetMail();
    await this.openResetForm();
    await this.fillNewPassword(data.readEnv('TEST_PASSWORD'));
    await this.submitReset();
    await this.checkEqual(
      await this.submitLogin(this.email),
      data.loginCodes.ok,
      'Код входа с исходным паролем после возврата',
    );
    this.passwordChanged = false;
  }

  /** Cleanup: возвращает исходный пароль, если он мог смениться, закрывает вкладки и удаляет письма кейса. */
  async cleanCase(): Promise<void> {
    try {
      if (this.passwordChanged && this.email)
        await test.step(`Выполнить возврат исходного пароля [запрос=${data.resetRequest.path}]`, () =>
          this.restorePassword());
    } finally {
      await super.cleanCase();
    }
  }

  /**
   * Сценарий AA-900073-001: на странице "Reset password for <Email>" ввести новый пароль в оба поля,
   * нажать "Reset", убедиться, что открылась страница "Reset password" и вход работает с новым паролем.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkResetPasswordNew({
    resetPasswordNewPage: reset,
    expectedResult,
  }: ResetPasswordNewFixtures): Promise<void> {
    const newPassword = data.readEnv('TEST_PASSWORD_NEW');
    await reset.checkVisibility(
      [reset.enterPasswordInput, reset.confirmPasswordInput, reset.resetButton],
      data.expected.form,
    );
    // Шаги 1 и 2: ввести новый пароль в поля "Enter password" и "Confirm password".
    await reset.fillNewPassword(newPassword);
    // Шаг 3: нажать "Reset".
    await reset.submitReset();
    await reset.checkTitle(
      reset.readResetForm(),
      data.texts.pageTitle,
      'Страница после нажатия "Reset"',
      data.expected.resetPage,
    );
    await reset.checkEqual(
      await reset.submitLogin(reset.email, newPassword),
      data.loginCodes.ok,
      'Код входа с новым паролем',
      expectedResult,
    );
  }
}
