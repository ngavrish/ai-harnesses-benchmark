import { MOBILE_AUTH } from '../testdata/mobileAuth.js';
import type { AnonymousIdentity } from '../api/AuthScenarioApi.js';
import { ScreenObject } from './ScreenObject.js';

type MobileFixtures = Parameters<
  Parameters<typeof import('../testdata/uiScenarioFixtures.w7-1.js').mobileTest>[2]
>[0];

export class AndroidLoginScreen extends ScreenObject {
  private anonymousIdentity?: AnonymousIdentity;

  /**
   * Находит Android-элемент по resource-id с учётом настроенного пакета приложения.
   * @param id — Часть resource-id после имени пакета.
   * @returns Объект элемента WebdriverIO.
   */
  getById(id: string) {
    return this.driver.$(`id=${this.config.appPackage}:id/${id}`);
  }

  /**
   * Возвращает поле адреса электронной почты signin_email_edittext.
   * @returns Элемент поля электронной почты.
   */
  get signinEmailEditText() {
    return this.getById('signin_email_edittext');
  }

  /**
   * Возвращает поле пароля signin_password_edittext.
   * @returns Элемент поля пароля.
   */
  get signinPasswordEditText() {
    return this.getById('signin_password_edittext');
  }

  /**
   * Возвращает кнопку действия progress_menu_title текущего экрана.
   * @returns Элемент кнопки входа или восстановления.
   */
  get progressMenuTitle() {
    return this.getById('progress_menu_title');
  }

  /**
   * Возвращает переключатель видимости пароля text_input_end_icon.
   * @returns Элемент значка видимости пароля.
   */
  get textInputEndIcon() {
    return this.getById('text_input_end_icon');
  }

  /**
   * Возвращает сообщение ошибки textinput_error.
   * @returns Элемент текста ошибки поля.
   */
  get textInputError() {
    return this.getById('textinput_error');
  }

  /**
   * Возвращает ссылку восстановления доступа signin_forgot_password.
   * @returns Элемент ссылки восстановления.
   */
  get signinForgotPassword() {
    return this.getById('signin_forgot_password');
  }

  /**
   * Возвращает поле адреса на экране восстановления forgot_password.
   * @returns Элемент поля восстановления.
   */
  get forgotPasswordEditText() {
    return this.getById('forgot_password');
  }

  /**
   * Возвращает кнопку перехода ко входу landing_login на начальном экране.
   * @returns Элемент кнопки открытия формы входа.
   */
  get landingLoginButton() {
    return this.getById('landing_login');
  }

  /**
   * Возвращает кнопку панели с accessibility-id Navigate up.
   * @returns Элемент кнопки возврата.
   */
  get navigateUp() {
    return this.driver.$('~Navigate up');
  }

  /**
   * Проходит доступные разрешения и начальные экраны, пока не появится поле электронной почты формы входа.
   */
  async open() {
    // First-launch onboarding is independent of login and may vary by Android version.
    await this.driver.waitUntil(
      async () => {
        if (await this.signinEmailEditText.isDisplayed()) return true;
        for (const selector of [
          'id=android:id/ok',
          'id=com.android.permissioncontroller:id/permission_allow_button',
          `id=${this.config.appPackage}:id/nextView`,
          `id=${this.config.appPackage}:id/landing_login`,
        ]) {
          const element = this.driver.$(selector);
          if (await element.isDisplayed()) {
            await this.click(element);
            break;
          }
        }
        return false;
      },
      {
        timeout: this.config.timeoutMs,
        interval: this.config.pollIntervalMs,
        timeoutMsg: 'Экран входа Android не появился',
      },
    );
  }

  /**
   * Сворачивает приложение, немедленно активирует его и ожидает восстановления формы входа.
   */
  async backgroundAndResume() {
    // Negative duration backgrounds indefinitely; activation resumes without an arbitrary sleep.
    await this.driver.background(-1);
    await this.driver.activateApp(this.config.appPackage);
    await this.waitFor(this.signinEmailEditText);
  }

  /**
   * Меняет портретную ориентацию на альбомную или обратно и ожидает доступности формы входа.
   */
  async rotate() {
    const orientation = await this.driver.getOrientation();
    await this.driver.setOrientation(orientation === 'PORTRAIT' ? 'LANDSCAPE' : 'PORTRAIT');
    await this.waitFor(this.signinEmailEditText);
  }

  /**
   * Проверяет начальное состояние мобильной формы входа.
   * Ожидает доступные элементы управления, правильную подпись кнопки и скрытый пароль.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkLoginControls({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.checkVisibility(login.signinEmailEditText);
    await login.checkEnabled(login.signinEmailEditText);
    await login.checkVisibility(login.signinPasswordEditText);
    await login.checkEnabled(login.signinPasswordEditText);
    await login.checkVisibility(login.progressMenuTitle);
    await login.checkEnabled(login.progressMenuTitle);
    await login.checkVisibility(login.textInputEndIcon);
    await login.checkEnabled(login.textInputEndIcon);
    await login.checkVisibility(login.signinForgotPassword);
    await login.checkEnabled(login.signinForgotPassword);
    await login.checkAttribute(login.signinPasswordEditText, 'password', 'true');
    await login.checkText(
      login.progressMenuTitle,
      MOBILE_AUTH.loginLabel,
      undefined,
      expectedResult,
    );
  }

  /**
   * Отправляет мобильную форму с пустым адресом и заполненным паролем.
   * Ожидает ошибку формата адреса и сохранение формы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmptyEmailFormat({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.invalidEmails[0]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.emailFormat);
    await login.checkVisibility(login.signinEmailEditText, expectedResult);
  }

  /**
   * Отправляет мобильную форму с адресом без символа @.
   * Ожидает ошибку формата адреса и сохранение формы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmailWithoutAtSign({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.invalidEmails[1]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.emailFormat);
    await login.checkVisibility(login.signinEmailEditText, expectedResult);
  }

  /**
   * Отправляет мобильную форму с адресом без домена.
   * Ожидает ошибку формата адреса и сохранение формы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmailWithoutDomain({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.invalidEmails[2]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.emailFormat);
    await login.checkVisibility(login.signinEmailEditText, expectedResult);
  }

  /**
   * Отправляет мобильную форму с адресом без имени перед символом @.
   * Ожидает ошибку формата адреса и сохранение формы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmailWithoutLocalPart({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.invalidEmails[3]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.emailFormat);
    await login.checkVisibility(login.signinEmailEditText, expectedResult);
  }

  /**
   * Отправляет мобильную форму с пробелом внутри адреса.
   * Ожидает ошибку формата адреса и сохранение формы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmailWithEmbeddedSpace({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.invalidEmails[4]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.emailFormat);
    await login.checkVisibility(login.signinEmailEditText, expectedResult);
  }

  /**
   * Отправляет пустую мобильную форму входа.
   * Ожидает проверку электронной почты до проверки пароля.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmptyLoginValidationOrder({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.click(login.progressMenuTitle);

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.emailFormat,
      undefined,
      expectedResult,
    );
  }

  /**
   * Отправляет корректный адрес без пароля.
   * Ожидает сообщение об обязательном пароле.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkMissingLoginPassword({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.click(login.progressMenuTitle);

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.password,
      undefined,
      expectedResult,
    );
  }

  /**
   * Исправляет некорректный адрес и повторяет отправку без пароля.
   * Ожидает замену ошибки адреса сообщением об обязательном пароле.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkCorrectedEmailValidation({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.invalidEmail);
    await login.click(login.progressMenuTitle);
    await login.checkText(login.textInputError, MOBILE_AUTH.errors.emailFormat);
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.click(login.progressMenuTitle);

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.password,
      undefined,
      expectedResult,
    );
  }

  /**
   * Дважды переключает видимость заполненного пароля.
   * Ожидает открытый, затем скрытый пароль без изменения введённого значения.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkPasswordVisibilityToggle({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.textInputEndIcon);
    await login.checkAttribute(login.signinPasswordEditText, 'password', 'false');
    await login.checkText(login.signinPasswordEditText, MOBILE_AUTH.password, { sensitive: true });
    await login.click(login.textInputEndIcon);

    await login.checkAttribute(login.signinPasswordEditText, 'password', 'true');
    await login.checkText(
      login.signinPasswordEditText,
      MOBILE_AUTH.password,
      { sensitive: true },
      expectedResult,
    );
  }

  /**
   * Вводит данные незарегистрированного пользователя на мобильном экране.
   * Ожидает отказ авторизации и доступную для повторной попытки форму входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkUnknownAccountLogin({
    expectedResult,
    anonymousAndroidLogin: login,
  }: MobileFixtures): Promise<void> {
    const anonymousIdentity = login.getAnonymousIdentity();
    await login.fill(login.signinEmailEditText, anonymousIdentity.email);
    await login.fill(login.signinPasswordEditText, anonymousIdentity.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.unknownAccount);
    await login.checkVisibility(login.signinEmailEditText);
    await login.checkEnabled(login.progressMenuTitle, expectedResult);
  }

  /**
   * Отправляет форму клавишей Done после ввода адреса без пароля.
   * Ожидает сообщение об обязательном пароле.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkLoginWithKeyboardDone({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.click(login.signinPasswordEditText);
    await login.execute('mobile: performEditorAction', { action: 'done' });

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.password,
      undefined,
      expectedResult,
    );
  }

  /**
   * Открывает восстановление с введённым адресом и возвращается на вход.
   * Ожидает сохранение адреса на обоих экранах без отправки запроса восстановления.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkPasswordRecoveryAddress({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.click(login.signinForgotPassword);
    await login.waitFor(login.forgotPasswordEditText);
    await login.checkText(login.forgotPasswordEditText, MOBILE_AUTH.email);
    await login.checkText(login.progressMenuTitle, MOBILE_AUTH.recoveryLabel);
    await login.click(login.navigateUp);
    await login.waitFor(login.signinEmailEditText);

    await login.checkText(login.signinEmailEditText, MOBILE_AUTH.email, undefined, expectedResult);
  }

  /**
   * Возвращается на начальный экран кнопкой панели и снова открывает вход.
   * Ожидает доступную форму со скрытым паролем.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkToolbarBackNavigation({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.click(login.navigateUp);
    await login.waitFor(login.landingLoginButton);
    await login.click(login.landingLoginButton);
    await login.waitFor(login.signinEmailEditText);

    await login.checkAttribute(login.signinPasswordEditText, 'password', 'true', expectedResult);
  }

  /**
   * Возвращается на начальный экран системной кнопкой и снова открывает вход.
   * Ожидает доступную форму со скрытым паролем.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkSystemBackNavigation({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.goBack();
    await login.waitFor(login.landingLoginButton);
    await login.click(login.landingLoginButton);
    await login.waitFor(login.signinEmailEditText);

    await login.checkAttribute(login.signinPasswordEditText, 'password', 'true', expectedResult);
  }

  /**
   * Сворачивает и возобновляет приложение после заполнения формы.
   * Ожидает сохранение адреса, пароля и его скрытого состояния.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkBackgroundResumeForm({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.backgroundAndResume();

    await login.checkText(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.checkAttribute(login.signinPasswordEditText, 'password', 'true');
    await login.checkText(
      login.signinPasswordEditText,
      MOBILE_AUTH.password,
      { sensitive: true },
      expectedResult,
    );
  }

  /**
   * Отправляет форму с адресом, окружённым пробелами.
   * Ожидает ошибку формата электронной почты.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkWhitespaceEmail({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.boundaryEmails[0][1]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.emailFormat,
      undefined,
      expectedResult,
    );
  }

  /**
   * Отправляет форму с адресом сверх допустимой длины.
   * Ожидает ошибку формата электронной почты.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkOverlongEmail({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.boundaryEmails[1][1]);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.emailFormat,
      undefined,
      expectedResult,
    );
  }

  /**
   * Очищает ранее заполненный пароль и отправляет форму.
   * Ожидает восстановление проверки обязательного пароля.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkClearedPasswordValidation({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.clearValue(login.signinPasswordEditText);
    await login.click(login.progressMenuTitle);

    await login.checkText(
      login.textInputError,
      MOBILE_AUTH.errors.password,
      undefined,
      expectedResult,
    );
  }

  /**
   * Закрывает открытую клавиатуру системной кнопкой назад.
   * Ожидает скрытую клавиатуру, сохранение адреса и формы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkKeyboardDismissal({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.click(login.signinEmailEditText);
    await login.checkKeyboardVisibility(true);
    await login.goBack();

    await login.checkKeyboardVisibility(false);
    await login.checkVisibility(login.signinEmailEditText);
    await login.checkText(login.signinEmailEditText, MOBILE_AUTH.email, undefined, expectedResult);
  }

  /**
   * Отправляет заполненную форму при отключённом соединении.
   * Ожидает сообщение об ошибке сети и доступную для повторной попытки форму.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkOfflineLogin({
    expectedResult,
    offlineAndroidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.click(login.progressMenuTitle);

    await login.checkSourcePattern(MOBILE_AUTH.connectionError);
    await login.checkVisibility(login.signinEmailEditText);
    await login.checkEnabled(login.progressMenuTitle, expectedResult);
  }

  /**
   * Поворачивает устройство после заполнения формы входа.
   * Ожидает сохранение адреса, пароля и его скрытого состояния.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRotatedLoginForm({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.fill(login.signinPasswordEditText, MOBILE_AUTH.password);
    await login.rotate();

    await login.checkText(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.checkAttribute(login.signinPasswordEditText, 'password', 'true');
    await login.checkText(
      login.signinPasswordEditText,
      MOBILE_AUTH.password,
      { sensitive: true },
      expectedResult,
    );
  }

  /**
   * Дважды отправляет форму без обязательного пароля.
   * Ожидает сообщение об ошибке и доступные поля адреса и пароля.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRepeatedInvalidLogin({
    expectedResult,
    androidLogin: login,
  }: MobileFixtures): Promise<void> {
    await login.fill(login.signinEmailEditText, MOBILE_AUTH.email);
    await login.click(login.progressMenuTitle);
    await login.click(login.progressMenuTitle);

    await login.checkText(login.textInputError, MOBILE_AUTH.errors.password);
    await login.checkEnabled(login.signinEmailEditText);
    await login.checkEnabled(login.signinPasswordEditText, expectedResult);
  }

  /** Сохраняет незарегистрированные учётные данные для мобильной проверки отказа.
   * @param identity Учётные данные с подтверждённым отказом сервера во входе.
   */
  setAnonymousIdentity(identity: AnonymousIdentity): void {
    this.anonymousIdentity = identity;
  }

  /** Возвращает подготовленные учётные данные или сообщает об отсутствующем предусловии. */
  private getAnonymousIdentity(): AnonymousIdentity {
    if (!this.anonymousIdentity)
      throw new Error('Для проверки неизвестного аккаунта требуется anonymousAndroidLogin');
    return this.anonymousIdentity;
  }
}
