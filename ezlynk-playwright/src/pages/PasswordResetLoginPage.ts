import { expect, test } from '@playwright/test';
import { PASSWORD_RESET_LOGIN as data } from '../testdata/passwordResetLogin.js';
import { PasswordResetUnblockPage } from './PasswordResetUnblockPage.js';

type PasswordResetLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/passwordResetLoginFixtures.js').test>[2]
>[0];

/**
 * Вход после сброса пароля (AA-900074-001).
 * Preconditions: подтверждённый техник кейса выбрал портал техника, вышел и сбросил пароль на
 * TEST_PASSWORD_NEW по письму "Reset Password"; открыта страница "LOG IN TO EZ LYNK".
 * Сценарий: вход со старым паролем отклоняется, вход с новым открывает "Customers".
 * Cleanup (база PasswordResetUnblockPage): выход, возврат TEST_PASSWORD, удаление писем кейса.
 */
export class PasswordResetLoginPage extends PasswordResetUnblockPage {
  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return 'aa900074';
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Находит ошибки поля Email формы входа (иконка (!) и тултип).
   * @returns Компонент ошибок поля.
   */
  get loginEmailError() {
    return this.getFieldError('email');
  }

  /**
   * Строит Email кейса: метка aa900074, номер повтора теста и запасной суффикс, метка прогона.
   * @param suffix Номер адреса (1 — без номера).
   * @returns Email кейса.
   */
  override buildEmail(suffix: number): string {
    return data.buildEmail(test.info().repeatEachIndex, suffix);
  }

  /**
   * Preconditions: подтверждённый техник кейса с порталом техника вышел и сбросил пароль на
   * TEST_PASSWORD_NEW через "Forgot your password?"; открыта страница "LOG IN TO EZ LYNK".
   */
  async prepareLoginCase(): Promise<void> {
    this.caseEmail = await this.selectCaseEmail();
    await this.submitLogin(this.caseEmail);
    await this.openTechnicianPortal();
    if (!(await this.readAccountRoles()).includes('technician')) {
      await this.createTechnicianAccount(this.caseEmail);
      await this.openTechnicianPortal();
    }
    // Выход без clearCookies: cookie SignHistory хранит выбранный портал для повторного входа.
    await this.logOutThroughUserMenu();
    const newPassword = this.readEnv('TEST_PASSWORD_NEW');
    await this.openLoginPage();
    await this.requestResetMail();
    await this.openResetForm();
    await this.submitNewPassword(newPassword);
    await expect.poll(() => this.readLoginCode(newPassword), { timeout: 60_000 }).toBe('ok');
    await this.closeMailTabs();
    await test.step(`Очистить сессию браузера [cookie=${data.sessionCookie}]`, async () => {
      await this.page.context().clearCookies({ name: data.sessionCookie });
    });
    await this.openLoginPage();
  }

  /**
   * Читает обязательную переменную окружения (значение берётся из .env через гейт).
   * @param name Имя переменной.
   * @returns Значение переменной.
   */
  readEnv(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`Не задана переменная окружения ${name}`);
    return value;
  }

  /**
   * Шаги 1–3 (и 4–5 с другим паролем): вводит Email и пароль, нажимает "Log in" и ждёт ответ входа.
   * @param password Пароль попытки.
   */
  async submitCaseLogin(password: string): Promise<void> {
    await this.fill(this.loginEmailInput, this.caseEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, password, { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.caseEmail);
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r) => r.url().includes(data.api.login));
    await this.click(this.logInButton);
    await response;
  }

  /**
   * Сценарий AA-900074-001: после сброса старый пароль не создаёт сессию и показывает ошибку,
   * новый пароль открывает портал техника на странице "Customers".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPasswordResetLogin({
    passwordResetLoginPage: login,
    expectedResult,
  }: PasswordResetLoginFixtures): Promise<void> {
    const oldPassword = login.readEnv('TEST_PASSWORD');
    const newPassword = login.readEnv('TEST_PASSWORD_NEW');

    // Шаги 1–3: Email кейса, старый пароль, "Log in".
    await login.submitCaseLogin(oldPassword);
    await login.checkEqual(
      await login.readSessionActive(),
      false,
      'Аутентифицированная сессия после входа со старым паролем',
      data.expected.noSession,
    );
    await login.checkUrl(login.page, data.routes.login, {}, data.expected.noSession);
    const error = login.loginEmailError;
    await login.checkVisibility(error.errorIconImage, data.expected.loginError);
    await login.click(error.errorIconImage);
    await login.checkText(error.errorTipContent, data.texts.loginError, data.expected.loginError);

    // Шаги 4–5: новый пароль в поле "Password", "Log in".
    await login.fill(login.loginPasswordInput, newPassword, { sensitive: true });
    await login.submitRelogin();
    await login.checkEqual(
      await login.readSessionActive(),
      true,
      'Аутентифицированная сессия после входа с новым паролем',
      data.expected.session,
    );
    await login.checkUrl(login.page, data.routes.customers, {}, data.expected.session);
    await login.checkVisibility(login.customersList, data.expected.session);
    await login.checkText(login.portalTitle, data.texts.technicianPortalTitle, expectedResult);
  }
}
