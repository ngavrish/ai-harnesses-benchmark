import { REGISTRATION as data } from '../testdata/registration.js';
import { WebPageObject } from './WebPageObject.w7-1.js';
import { FieldError } from './components/FieldError.w7-1.js';
import { WEB_ROUTES } from '../config/ui.js';
import { LoginApiError, type LoginApiClient } from '../api/LoginApiClient.js';
import { getConfirmationUrl, type OwnedLogin } from '../api/OwnedLogin.js';
import type { InboxMessage } from '../api/MailpitInbox.js';
import type { Page } from '@playwright/test';

type UiFixtures = Parameters<Parameters<typeof import('../uiFixtures.w7-1.js').test>[2]>[0];
type RegistrationFixtures = Parameters<
  Parameters<typeof import('../testdata/uiRegistrationFixtures.w7-1.js').registrationTest>[2]
>[0];
export class SignUpPage extends WebPageObject {
  private registrationContext?: { ownedLogin: OwnedLogin; loginApi: LoginApiClient };

  /**
   * Связывает страницу регистрации с браузером и базовым адресом сайта.
   *
   * @param page Браузерная страница сценария регистрации.
   * @param origin Базовый адрес сайта для регистрации и ссылок подтверждения.
   */
  constructor(
    readonly page: Page,
    private readonly origin: string,
  ) {
    super();
  }

  /**
   * Находит поле регистрации по значению атрибута name.
   *
   * @param name Имя поля email, password или confirmPassword.
   * @returns Локатор выбранного поля регистрации.
   */
  getField(name: 'email' | 'password' | 'confirmPassword') {
    return this.page.locator(`input[name="${name}"]`);
  }

  /**
   * Собирает локаторы электронной почты, пароля и подтверждения пароля.
   *
   * @returns Локаторы трёх полей формы регистрации в порядке отображения.
   */
  get registrationFields() {
    return [this.getField('email'), this.getField('password'), this.getField('confirmPassword')];
  }

  /**
   * Определяет origin текущего адреса браузерной страницы.
   *
   * @returns Протокол, хост и порт текущей страницы.
   */
  get currentOrigin() {
    return new URL(this.page.url()).origin;
  }

  /**
   * Определяет origin базового адреса, переданного странице регистрации.
   *
   * @returns Протокол, хост и порт настроенного сайта.
   */
  get configuredOrigin() {
    return new URL(this.origin).origin;
  }

  /**
   * Находит заголовок шага принятия условий использования по точному тексту.
   *
   * @returns Локатор заголовка Terms of Use.
   */
  get termsHeading() {
    return this.page.getByText('Please read and accept Terms of Use', { exact: true });
  }

  /**
   * Находит заголовок шага принятия политики конфиденциальности по точному тексту.
   *
   * @returns Локатор заголовка Privacy Policy.
   */
  get privacyHeading() {
    return this.page.getByText('Please read and accept Privacy Policy', { exact: true });
  }

  /**
   * Находит сообщение о необходимости проверить электронную почту.
   *
   * @returns Локатор заголовка ожидания подтверждения электронной почты.
   */
  get pendingHeading() {
    return this.page.getByText('Please check your email', { exact: false });
  }

  /**
   * Находит ссылку повторной отправки письма по точному тексту Resend Link.
   *
   * @returns Локатор ссылки повторной отправки подтверждения.
   */
  get resendLink() {
    return this.page.getByText('Resend Link', { exact: true });
  }

  /**
   * Находит приветствие после подтверждения регистрации.
   *
   * @returns Локатор приветственного заголовка WELCOME TO EZ LYNK!.
   */
  get welcomeHeading() {
    return this.page.getByText('WELCOME TO EZ LYNK!', { exact: false });
  }

  /**
   * Создаёт объект компонента ошибки для выбранного поля регистрации.
   *
   * @param name Имя поля email, password или confirmPassword.
   * @returns Компонент с локаторами ошибки выбранного поля.
   */
  getFieldError(name: 'email' | 'password' | 'confirmPassword') {
    return new FieldError(
      this.getField(name)
        .locator('xpath=ancestor::app-form-control')
        .locator('app-field-error-handler'),
    );
  }

  /**
   * Строит полный адрес регистрации из настроенного origin и маршрута приложения.
   *
   * @returns Полный адрес страницы регистрации.
   */
  get url() {
    return new URL(WEB_ROUTES.registration, this.origin).href;
  }

  /**
   * Находит кнопку продолжения по тексту Proceed без окружающих пробелов.
   *
   * @returns Локатор кнопки Proceed.
   */
  get proceedButton() {
    return this.page.locator('app-button').filter({ hasText: /^\s*Proceed\s*$/ });
  }

  /**
   * Находит видимую и доступную кнопку принятия юридического документа.
   *
   * @returns Локатор доступной кнопки Accept.
   */
  get acceptButton() {
    return this.page.locator('app-button.accept-button:visible:not(.disabled)');
  }

  /**
   * Находит видимый контейнер юридического документа.
   *
   * @returns Локатор содержимого текущего юридического документа.
   */
  get legalDocumentContent() {
    return this.page.locator('app-legal-document-content:visible');
  }

  /**
   * Находит iframe документа, которому приложение уже назначило минимальную высоту.
   *
   * @returns Локатор отрисованного iframe внутри видимого документа.
   */
  get renderedLegalDocumentFrame() {
    return this.legalDocumentContent.locator('iframe[style*="min-height"]');
  }

  /**
   * Ожидает письмо подтверждения, исключая идентификаторы ранее полученных писем.
   *
   * @param login Тестовая учётная запись с доступом к почтовому ящику.
   * @param previous Ранее полученные письма, которые не должны удовлетворять ожиданию.
   * @returns Новое письмо подтверждения регистрации.
   */
  waitForConfirmation(login: OwnedLogin, previous: InboxMessage[] = []) {
    return login.inbox.waitForConfirmation(previous.map((message) => message.ID));
  }

  /**
   * Извлекает ссылку подтверждения регистрации с проверкой ожидаемого адреса сайта.
   *
   * @param message Письмо, содержащее ссылку подтверждения.
   * @returns Ссылка подтверждения из письма либо отсутствие ссылки.
   */
  getConfirmationUrl(message: InboxMessage) {
    return getConfirmationUrl(message, this.origin);
  }

  /**
   * Проверяет наличие допустимой ссылки подтверждения регистрации в письме.
   *
   * @param message Полученное письмо подтверждения.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  checkConfirmationLink(message: InboxMessage, expectedResult?: string) {
    return this.checkEqual(
      Boolean(this.getConfirmationUrl(message)),
      true,
      `Ссылка подтверждения в письме ${message.Subject}`,
      expectedResult,
    );
  }

  /**
   * Проверяет прирост числа писем с заданной темой относительно сохранённого списка.
   *
   * @param login Тестовая учётная запись с почтовым ящиком.
   * @param previous Список писем до повторной отправки.
   * @param expected Ожидаемая тема и количество дополнительных писем.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkAdditionalConfirmation(
    login: OwnedLogin,
    previous: InboxMessage[],
    expected: { subject: string; additionalMessages: number },
    expectedResult?: string,
  ) {
    const current = await login.inbox.getMessages();
    await this.checkEqual(
      current.filter((message) => message.Subject === expected.subject).length,
      previous.filter((message) => message.Subject === expected.subject).length +
        expected.additionalMessages,
      `Количество писем с темой ${expected.subject}`,
      expectedResult,
    );
  }

  /**
   * Отправляет запрос входа и проверяет заданные признаки ответа после регистрации.
   *
   * @param api API-клиент входа.
   * @param login Тестовая учётная запись для проверки входа.
   * @param expected Ожидаемые успешность, границы HTTP-статуса и фрагмент сообщения ошибки.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkLoginResponse(
    api: LoginApiClient,
    login: OwnedLogin,
    expected: { ok?: boolean; minimumStatus?: number; maximumStatus?: number; message?: string },
    expectedResult?: string,
  ) {
    return this.recordCheck(
      `Проверить ответ API входа [URL=${api.endpointUrl}, ожидается=${JSON.stringify(expected)}]`,
      async () => {
        const response = await api.submit(login);
        if (expected.ok !== undefined)
          await this.checkEqual(
            response.ok(),
            expected.ok,
            'Успешность ответа POST /api/account/login',
          );
        if (expected.minimumStatus !== undefined)
          await this.checkMinimum(
            response.status(),
            expected.minimumStatus,
            'HTTP-статус ответа POST /api/account/login',
          );
        if (expected.maximumStatus !== undefined)
          await this.checkBelow(
            response.status(),
            expected.maximumStatus,
            'HTTP-статус ответа POST /api/account/login',
          );
        if (expected.message !== undefined)
          await this.checkContains(
            LoginApiError.parse(await response.json()).message,
            expected.message,
            'Сообщение ошибки ответа POST /api/account/login',
          );
      },
      expectedResult,
    );
  }

  /**
   * Продолжает регистрацию с тремя незаполненными полями.
   * Ожидает ошибки каждого обязательного поля без открытия юридических документов.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRequiredRegistrationFields({
    expectedResult,
    signUpPage: signup,
  }: UiFixtures): Promise<void> {
    await signup.click(signup.proceedButton);
    const emailError = signup.getFieldError('email');
    await emailError.checkVisibility(emailError.errorTipIcon);
    await emailError.checkTextContains(emailError.errorHandler, data.validation.requiredEmail);
    const passwordError = signup.getFieldError('password');
    await passwordError.checkVisibility(passwordError.errorTipIcon);
    await passwordError.checkTextContains(
      passwordError.errorHandler,
      data.validation.requiredPassword,
    );
    const confirmationError = signup.getFieldError('confirmPassword');

    await confirmationError.checkVisibility(confirmationError.errorTipIcon);
    await confirmationError.checkTextContains(
      confirmationError.errorHandler,
      data.validation.requiredConfirmation,
    );
    await signup.checkElementCount(
      signup.termsHeading,
      data.validation.hiddenLegalDocuments,
      expectedResult,
    );
  }

  /**
   * Заполняет форму и принимает только первый юридический документ.
   * Ожидает последовательное открытие условий и политики без запроса регистрации до последнего согласия.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRegistrationLegalDocuments({
    expectedResult,
    signUpPage: signup,
  }: UiFixtures): Promise<void> {
    signup.trackRequests(signup.page, data.validation.registrationRequest);
    await signup.fill(signup.getField('email'), data.validation.email);
    await signup.fill(signup.getField('password'), data.validation.password, { sensitive: true });
    await signup.fill(signup.getField('confirmPassword'), data.validation.password, {
      sensitive: true,
    });
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(signup.termsHeading);
    await signup.waitFor(signup.renderedLegalDocumentFrame);
    await signup.scrollToBottom(signup.legalDocumentContent);
    await signup.click(signup.acceptButton);

    await signup.checkVisibility(signup.privacyHeading);
    // Do not accept the final policy or create an orphan identity.
    await signup.checkRequestCount(
      signup.page,
      data.validation.registrationRequest,
      data.validation.requestsBeforeFinalAcceptance,
      expectedResult,
    );
  }

  /**
   * Проходит регистрацию нового адреса с принятием обоих юридических документов.
   * Ожидает письмо с подтверждением и запрет входа до подтверждения адреса.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkUnconfirmedRegistration({
    expectedResult,
    signUpPage: signup,
  }: RegistrationFixtures): Promise<void> {
    const { ownedLogin, loginApi } = signup.getRegistrationContext();
    const previous = await ownedLogin.inbox.getMessages();
    await signup.checkVisibility(signup.registrationFields);
    await signup.checkValue(signup.getField('email'), ownedLogin.email);
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(signup.termsHeading);
    await signup.waitFor(signup.renderedLegalDocumentFrame);
    await signup.scrollToBottom(signup.legalDocumentContent);
    await signup.click(signup.acceptButton);
    await signup.checkVisibility(signup.privacyHeading);
    ownedLogin.enableAccountCleanup();
    await signup.waitFor(signup.renderedLegalDocumentFrame);
    await signup.scrollToBottom(signup.legalDocumentContent);
    await signup.click(signup.acceptButton);
    await signup.checkVisibility(signup.pendingHeading);
    await signup.checkVisibility(signup.resendLink);
    const message = await signup.waitForConfirmation(ownedLogin, previous);

    await signup.checkConfirmationLink(message);
    await signup.checkLoginResponse(
      loginApi,
      ownedLogin,
      data.responses.unconfirmedRegistration,
      expectedResult,
    );
  }

  /**
   * Проверяет ожидаемый результат подтверждения аккаунта для отдельного сценария чеклиста.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRegistrationConfirmation({
    expectedResult,
    registrationPage: signup,
  }: RegistrationFixtures): Promise<void> {
    const { ownedLogin, loginApi } = signup.getRegistrationContext();
    await signup.checkLoginResponse(loginApi, ownedLogin, data.responses.unconfirmed);
    const message = await signup.waitForConfirmation(ownedLogin);
    await signup.goto(signup.page, signup.getConfirmationUrl(message), { sensitive: true });

    await signup.checkVisibility(signup.welcomeHeading);
    await signup.checkEqual(
      signup.currentOrigin,
      signup.configuredOrigin,
      'Origin страницы подтверждения регистрации',
    );
    await signup.checkLoginResponse(loginApi, ownedLogin, data.responses.confirmed, expectedResult);
  }

  /**
   * Повторно отправляет письмо со страницы ожидания подтверждения.
   * Ожидает дополнительное письмо с корректной ссылкой без подтверждения учётной записи.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkResentConfirmation({
    expectedResult,
    pendingSignUpPage: signup,
  }: RegistrationFixtures): Promise<void> {
    const { ownedLogin, loginApi } = signup.getRegistrationContext();
    const previous = await ownedLogin.inbox.getMessages();
    await signup.click(signup.resendLink);
    const message = await signup.waitForConfirmation(ownedLogin, previous);

    await signup.checkConfirmationLink(message);
    await signup.checkAdditionalConfirmation(ownedLogin, previous, data.resend);
    await signup.checkLoginResponse(
      loginApi,
      ownedLogin,
      data.responses.resentUnconfirmed,
      expectedResult,
    );
  }

  /**
   * Проходит регистрацию с уже подтверждённым адресом.
   * Ожидает подсказку о занятом адресе после принятия юридических документов.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkConfirmedDuplicateEmail({
    expectedResult,
    signUpPage: signup,
  }: RegistrationFixtures): Promise<void> {
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(signup.termsHeading);
    await signup.waitFor(signup.renderedLegalDocumentFrame);
    await signup.scrollToBottom(signup.legalDocumentContent);
    await signup.click(signup.acceptButton);
    await signup.checkVisibility(signup.privacyHeading);
    await signup.waitFor(signup.renderedLegalDocumentFrame);
    await signup.scrollToBottom(signup.legalDocumentContent);
    await signup.click(signup.acceptButton);
    const error = signup.getFieldError('email');
    await error.click(error.errorTipIcon);

    await error.checkText(error.errorTipContent, data.duplicateEmail.message, expectedResult);
  }

  /** Сохраняет выделенный аккаунт и API-клиент для проверок регистрации.
   * @param ownedLogin Аккаунт с управляемой очисткой и отдельным почтовым ящиком.
   * @param loginApi Клиент API входа на том же стенде.
   */
  setRegistrationContext(ownedLogin: OwnedLogin, loginApi: LoginApiClient): void {
    this.registrationContext = { ownedLogin, loginApi };
  }

  /** Возвращает зависимости регистрации или сообщает об отсутствующем предусловии. */
  private getRegistrationContext() {
    if (!this.registrationContext)
      throw new Error('Для проверки регистрации требуется выделенный аккаунт и API-клиент');
    return this.registrationContext;
  }
}
