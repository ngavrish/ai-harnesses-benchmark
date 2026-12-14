import { loadConfig } from '../config.js';
import { LOGIN_DATA } from '../testdata/login.js';
import type { AnonymousIdentity } from '../api/AuthScenarioApi.js';
import { WebPageObject } from './WebPageObject.w7-1.js';
import { FieldError } from './components/FieldError.w7-1.js';
import { ForgotPasswordPage } from './ForgotPasswordPage.w7-1.js';
import { SignUpPage } from './SignUpPage.w7-1.js';
import { loadUiConfig } from '../config/ui.js';
import { WEB_AUTH as webAuthData } from '../testdata/webAuth.js';
import { interceptLogin } from '../api/LoginApiMock.js';
import {
  LoginApiError,
  type LoginApiClient,
  type LoginCredentials,
} from '../api/LoginApiClient.js';
import type { APIResponse, Locator, Page, Request, Response } from '@playwright/test';

type WebAuthFixtures = Parameters<
  Parameters<typeof import('../testdata/webAuthFixtures.w7-1.js').test>[2]
>[0];
type LoginFixtures = Parameters<
  Parameters<typeof import('../testdata/loginFixtures.w7-1.js').test>[2]
>[0];

type CapturedResponse =
  { ok: true; response: Response | APIResponse } | { ok: false; error: unknown };

/** Локаторы формы входа, управление ответами и проверки результатов входа. */
export class LoginPage extends WebPageObject {
  private anonymousIdentity?: AnonymousIdentity;
  serverVersion = '';

  private interceptedRequest?: Request;
  private pendingResponse?: Promise<CapturedResponse>;
  private initialCookieCount?: number;

  /**
   * Связывает страницу входа с браузерной страницей и адресом открытия.
   *
   * @param page Браузерная страница формы входа.
   * @param url Адрес страницы входа.
   */
  constructor(
    readonly page: Page,
    readonly url: string,
  ) {
    super();
  }

  /**
   * Находит поле электронной почты по атрибуту name="email".
   *
   * @returns Локатор поля электронной почты.
   */
  get emailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле пароля по атрибуту name="password".
   *
   * @returns Локатор поля пароля.
   */
  get passwordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку отправки формы с текстом Log in.
   *
   * @returns Локатор кнопки входа в форме.
   */
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: 'Log in' });
  }

  /**
   * Находит флажок сохранения входа в компоненте app-check-box.
   *
   * @returns Локатор флажка Remember me.
   */
  get rememberMeCheckbox(): Locator {
    return this.page.locator('app-check-box input[type="checkbox"]');
  }

  /**
   * Находит подпись флажка сохранения входа.
   *
   * @returns Локатор подписи Remember me.
   */
  get rememberMeLabel(): Locator {
    return this.page.locator('app-check-box label');
  }

  /**
   * Находит переключатель видимости пароля по CSS-классу контейнера.
   *
   * @returns Локатор переключателя видимости пароля.
   */
  get passwordVisibilityToggle(): Locator {
    return this.page.locator('.password-eye-container');
  }

  /**
   * Находит ссылку Forgot your password? по роли и тексту.
   *
   * @returns Локатор ссылки восстановления пароля.
   */
  get forgotPasswordLink(): Locator {
    return this.page.getByRole('link', { name: 'Forgot your password?' });
  }

  /**
   * Находит ссылку create a login по роли и тексту.
   *
   * @returns Локатор ссылки создания учётной записи.
   */
  get createLoginLink(): Locator {
    return this.page.getByRole('link', { name: 'create a login' });
  }

  /**
   * Находит ссылку Try emulation mode по роли и тексту.
   *
   * @returns Локатор ссылки режима эмуляции.
   */
  get emulationLink(): Locator {
    return this.page.getByRole('link', { name: 'Try emulation mode' });
  }

  /**
   * Находит компонент ошибки внутри родительского контрола указанного поля.
   *
   * @param field Имя поля email или password.
   * @returns Локатор компонента ошибки выбранного поля.
   */
  getFieldError(field: 'email' | 'password'): Locator {
    return this.page
      .locator(`input[name="${field}"]`)
      .locator('xpath=ancestor::app-form-control')
      .locator('app-field-error-handler');
  }

  /**
   * Создаёт объект компонента ошибок поля электронной почты.
   *
   * @returns Компонент с локаторами значка и текста ошибки электронной почты.
   */
  get emailError() {
    return new FieldError(this.getFieldError('email'));
  }

  /**
   * Находит заголовок серверной ошибки по точному тексту.
   *
   * @returns Локатор заголовка Ooops! Something went wrong.
   */
  get serverErrorTitle(): Locator {
    return this.page.getByText('Ooops! Something went wrong', { exact: true });
  }

  /**
   * Находит описание серверной ошибки по точному тексту.
   *
   * @returns Локатор текста с предложением обновить страницу или повторить попытку.
   */
  get serverErrorDescription() {
    return this.page.getByText('Please refresh the page or try again later.', { exact: true });
  }

  /**
   * Создаёт объект страницы восстановления пароля для текущей браузерной страницы.
   *
   * @returns Объект восстановления пароля с настроенной раскладкой формы.
   */
  get recoveryPage() {
    return new ForgotPasswordPage(this.page, loadUiConfig().recoveryLayout);
  }

  /**
   * Создаёт объект страницы регистрации для текущей браузерной страницы.
   *
   * @returns Объект регистрации с адресом сайта, взятым из страницы входа.
   */
  get signUpPage() {
    return new SignUpPage(this.page, this.url);
  }

  /**
   * Отправляет пустую форму входа и проверяет изображение ошибки обязательной электронной почты.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRequiredEmailErrorIcon({
    expectedResult,
    loginPage,
  }: WebAuthFixtures): Promise<void> {
    await loginPage.click(loginPage.logInButton);
    const emailError = loginPage.emailError;
    await emailError.checkVisibility(emailError.errorIconImage);
    await emailError.checkAttribute(
      emailError.errorIconImage,
      'src',
      webAuthData.errorIconSource,
      undefined,
      expectedResult,
    );
  }

  /**
   * Отправляет пустую форму входа и проверяет подсказку ошибки электронной почты при наведении.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRequiredEmailErrorOnHover({
    expectedResult,
    loginPage,
  }: WebAuthFixtures): Promise<void> {
    await loginPage.click(loginPage.logInButton);
    const emailError = loginPage.emailError;
    await emailError.hover(emailError.errorTipIcon);
    await emailError.checkVisibility(emailError.errorTipContent);
    await emailError.checkTextContains(
      emailError.errorTipContent,
      webAuthData.requiredFieldMessage,
      expectedResult,
    );
  }

  /**
   * Нажимает значок ошибки пустого адреса и проверяет подсказку после отвода указателя.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkPinnedRequiredEmailError({
    expectedResult,
    loginPage,
  }: WebAuthFixtures): Promise<void> {
    await loginPage.click(loginPage.logInButton);
    const emailError = loginPage.emailError;
    await emailError.click(emailError.errorTipIcon);
    await loginPage.hover(loginPage.logInButton);
    await emailError.checkVisibility(emailError.errorTipContent);
    await emailError.checkTextContains(
      emailError.errorTipContent,
      webAuthData.requiredFieldMessage,
      expectedResult,
    );
  }

  /**
   * Проверяет демонстрационный неверный заголовок для воспроизводимого падения в отчёте.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkDemonstrationPageTitle({
    expectedResult,
    loginPage,
  }: WebAuthFixtures): Promise<void> {
    await loginPage.checkVisibility(loginPage.logInButton);
    await loginPage.checkTitle(
      loginPage.page,
      webAuthData.demonstration.title,
      webAuthData.demonstration.message,
      expectedResult,
    );
  }

  /**
   * Подменяет ответ POST /api/account/login и сохраняет перехваченный запрос для проверок.
   *
   * @param status HTTP-статус подменённого ответа.
   * @param body Тело подменённого ответа.
   */
  async mockLoginResponse(status: number, body: unknown): Promise<void> {
    await this.performAction(
      `Подменить HTTP-ответ входа [путь=${new URL(this.url).pathname}, статус=${status}]`,
      async () => {
        this.interceptedRequest = undefined;
        await interceptLogin(this.page, status, body, this.serverVersion, (request) => {
          this.interceptedRequest = request;
        });
      },
    );
  }

  /**
   * Проверяет HTTP-метод последнего перехваченного запроса входа.
   *
   * @param expected Ожидаемый HTTP-метод запроса.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  checkRequestMethod(expected: string, expectedResult?: string) {
    return this.checkEqual(
      this.interceptedRequest?.method(),
      expected,
      'HTTP-метод перехваченного запроса /api/account/login',
      expectedResult,
    );
  }

  /**
   * Проверяет заголовок последнего перехваченного запроса входа по шаблону.
   *
   * @param name Имя HTTP-заголовка в нижнем регистре.
   * @param expected Регулярное выражение для значения заголовка.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  checkRequestHeader(name: string, expected: RegExp, expectedResult?: string) {
    return this.checkPattern(
      this.interceptedRequest?.headers()[name],
      expected,
      `Заголовок ${name} перехваченного запроса /api/account/login`,
      expectedResult,
    );
  }

  /**
   * Проверяет отсортированный набор полей JSON-тела перехваченного запроса входа.
   *
   * @param expected Ожидаемые имена полей в отсортированном порядке.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  checkRequestBodyKeys(expected: string[], expectedResult?: string) {
    return this.checkDeepEqual(
      Object.keys(this.interceptedRequest?.postDataJSON() ?? {}).sort(),
      expected,
      'Поля тела перехваченного запроса /api/account/login',
      expectedResult,
    );
  }

  /**
   * Подключает ожидание POST /api/account/login до нажатия кнопки и сохраняет ответ либо ошибку ожидания.
   */
  startResponseTracking(): void {
    this.pendingResponse = this.page
      .waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/account/login' &&
          response.request().method() === 'POST',
      )
      .then(
        (response) => ({ ok: true, response }),
        (error: unknown) => ({ ok: false, error }),
      );
  }

  /**
   * Отправляет учётные данные через независимый API-контекст и сохраняет ответ для последующих проверок.
   *
   * @param client API-клиент входа с собственным контекстом запросов.
   * @param credentials Учётные данные для запроса входа.
   */
  async submitApi(client: LoginApiClient, credentials: LoginCredentials): Promise<void> {
    await this.performAction(
      `Отправить запрос входа через API [URL=${client.endpointUrl}]`,
      async () => {
        const response = await client.submit(credentials);
        this.pendingResponse = Promise.resolve({ ok: true, response });
      },
    );
  }

  /**
   * Ожидает ранее подключённый или сохранённый ответ входа и передаёт ошибку ожидания вызывающему коду.
   *
   * @returns Перехваченный браузерный либо независимый API-ответ входа.
   */
  private waitForTrackedResponse(): Promise<Response | APIResponse> {
    return this.performAction(
      `Дождаться HTTP-ответа входа [страница=${new URL(this.url).pathname}]`,
      async () => {
        if (!this.pendingResponse)
          throw new Error('Сначала включите ожидание ответа или отправьте API-запрос');
        const captured = await this.pendingResponse;
        if (!captured.ok) throw captured.error;
        return captured.response;
      },
    );
  }

  /**
   * Проверяет HTTP-статус сохранённого ответа входа.
   *
   * @param expected Ожидаемый HTTP-статус.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkResponseStatus(expected: number, expectedResult?: string): Promise<void> {
    const response = await this.waitForTrackedResponse();
    await this.checkEqual(
      response.status(),
      expected,
      'HTTP-статус ответа POST /api/account/login',
      expectedResult,
    );
  }

  /**
   * Проверяет HTTP-статус ответа входа в диапазоне от minimum включительно до maximum исключительно.
   *
   * @param minimum Включительная нижняя граница HTTP-статуса.
   * @param maximum Исключительная верхняя граница HTTP-статуса.
   * @param message Дополнительное пояснение к проверкам границ.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkResponseStatusInRange(
    minimum: number,
    maximum: number,
    message = 'HTTP-статус ответа POST /api/account/login',
    expectedResult?: string,
  ): Promise<void> {
    const response = await this.waitForTrackedResponse();
    await this.checkMinimum(response.status(), minimum, message);
    await this.checkBelow(response.status(), maximum, message, expectedResult);
  }

  /**
   * Разбирает JSON-ошибку ответа входа и проверяет её сообщение.
   *
   * @param expected Ожидаемое сообщение ошибки API.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkResponseErrorMessage(expected: string, expectedResult?: string): Promise<void> {
    const response = await this.waitForTrackedResponse();
    const error = LoginApiError.parse(await response.json());
    await this.checkEqual(
      error.message,
      expected,
      'Сообщение ошибки ответа POST /api/account/login',
      expectedResult,
    );
  }

  /**
   * Разбирает JSON-ошибку ответа входа и проверяет её код по шаблону.
   *
   * @param expected Регулярное выражение для кода ошибки API.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkResponseErrorCode(expected: RegExp, expectedResult?: string): Promise<void> {
    const response = await this.waitForTrackedResponse();
    const error = LoginApiError.parse(await response.json());
    await this.checkPattern(
      error.error,
      expected,
      'Код ошибки ответа POST /api/account/login',
      expectedResult,
    );
  }

  /**
   * Проверяет отсутствие заголовка в сохранённом ответе входа.
   *
   * @param name Имя проверяемого заголовка в нижнем регистре.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkResponseHeaderAbsent(name: string, expectedResult?: string): Promise<void> {
    const response = await this.waitForTrackedResponse();
    await this.checkUndefined(
      response.headers()[name],
      `Заголовок ${name} ответа POST /api/account/login`,
      expectedResult,
    );
  }

  /**
   * Запоминает количество cookies браузерного контекста до действия.
   */
  async snapshotCookies(): Promise<void> {
    await this.performAction(
      `Запомнить количество cookies браузерного контекста [страница=${new URL(this.url).pathname}]`,
      async () => {
        this.initialCookieCount = (await this.page.context().cookies()).length;
      },
    );
  }

  /**
   * Проверяет, что в браузерном контексте присутствуют только cookies защиты от CSRF.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkAnonymousCookies(expectedResult?: string): Promise<void> {
    const cookies = await this.page.context().cookies();
    await this.checkDeepEqual(
      cookies.filter((cookie) => !cookie.name.startsWith('.AspNetCore.Antiforgery.')),
      [],
      'Cookies браузерного контекста за исключением antiforgery',
      expectedResult,
    );
  }

  /**
   * Проверяет, что количество cookies совпадает с ранее сохранённым значением.
   * @param expectedResult Текст expected для финального шага проверки.
   */
  async checkUnchangedCookieCount(expectedResult?: string): Promise<void> {
    if (this.initialCookieCount === undefined)
      throw new Error('Сначала сохраните количество cookies');
    await this.checkEqual(
      (await this.page.context().cookies()).length,
      this.initialCookieCount,
      'Количество cookies после отклонённого входа',
      expectedResult,
    );
  }

  /**
   * Проверяет открывшуюся веб-форму входа.
   * Ожидает настроенный заголовок, видимые поля и кнопку входа, скрытый пароль.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkLoginControls({ expectedResult, loginPage }: LoginFixtures): Promise<void> {
    await loginPage.checkTitle(loginPage.page, loadConfig().webExpectedTitle);
    await loginPage.checkVisibility(loginPage.emailInput);
    await loginPage.checkVisibility(loginPage.passwordInput);
    await loginPage.checkAttribute(loginPage.passwordInput, 'type', 'password');
    await loginPage.checkVisibility(loginPage.logInButton, expectedResult);
  }

  /**
   * Отправляет пустую веб-форму входа.
   * Ожидает ошибки обоих обязательных полей без запроса авторизации и смены страницы.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmptyLoginValidation({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    loginPage.trackRequests(loginPage.page, LOGIN_DATA.request);
    await loginPage.mockLoginResponse(503, {});
    await loginPage.click(loginPage.logInButton);

    await loginPage.checkClass(loginPage.emailInput, LOGIN_DATA.withErrorClass);
    await loginPage.checkClass(loginPage.passwordInput, LOGIN_DATA.withErrorClass);
    await loginPage.checkTextContains(loginPage.getFieldError('email'), LOGIN_DATA.requiredMessage);
    await loginPage.checkTextContains(
      loginPage.getFieldError('password'),
      LOGIN_DATA.requiredMessage,
    );
    await loginPage.checkRequestCount(loginPage.page, LOGIN_DATA.request, 0);
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl, undefined, expectedResult);
  }

  /**
   * Отправляет веб-форму с паролем без адреса.
   * Ожидает ошибку обязательного адреса без запроса авторизации и смены страницы.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkMissingLoginEmail({ expectedResult, loginPage }: LoginFixtures): Promise<void> {
    loginPage.trackRequests(loginPage.page, LOGIN_DATA.request);
    await loginPage.mockLoginResponse(503, {});
    await loginPage.fill(loginPage.passwordInput, LOGIN_DATA.invalidPassword, { sensitive: true });
    await loginPage.click(loginPage.logInButton);

    await loginPage.checkTextContains(loginPage.getFieldError('email'), LOGIN_DATA.requiredMessage);
    await loginPage.checkRequestCount(loginPage.page, LOGIN_DATA.request, 0);
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl, undefined, expectedResult);
  }

  /**
   * Отправляет веб-форму с адресом без пароля.
   * Ожидает ошибку обязательного пароля без запроса авторизации и смены страницы.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkMissingLoginPassword({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    loginPage.trackRequests(loginPage.page, LOGIN_DATA.request);
    await loginPage.mockLoginResponse(503, {});
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.invalidEmail, { sensitive: true });
    await loginPage.click(loginPage.logInButton);

    await loginPage.checkTextContains(
      loginPage.getFieldError('password'),
      LOGIN_DATA.requiredMessage,
    );
    await loginPage.checkRequestCount(loginPage.page, LOGIN_DATA.request, 0);
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl, undefined, expectedResult);
  }

  /**
   * Вводит слишком длинный адрес, затем адрес с окружающими пробелами.
   * Ожидает ограничение в 254 символа и удаление окружающих пробелов после потери фокуса.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkLoginEmailLengthAndTrimming({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.overlongEmail);
    await loginPage.checkInputLength(loginPage.emailInput, LOGIN_DATA.maximumEmailLength);
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.paddedEmail);
    await loginPage.focus(loginPage.passwordInput);

    await loginPage.checkValue(loginPage.emailInput, LOGIN_DATA.invalidEmail, expectedResult);
  }

  /**
   * Дважды переключает видимость пароля в веб-форме.
   * Ожидает переход от скрытого пароля к открытому и обратно.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkPasswordVisibilityToggle({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    await loginPage.fill(loginPage.passwordInput, LOGIN_DATA.dummyPassword, { sensitive: true });
    await loginPage.checkAttribute(loginPage.passwordInput, 'type', 'password');
    await loginPage.click(loginPage.passwordVisibilityToggle);
    await loginPage.checkAttribute(loginPage.passwordInput, 'type', 'text');
    await loginPage.click(loginPage.passwordVisibilityToggle);

    await loginPage.checkAttribute(
      loginPage.passwordInput,
      'type',
      'password',
      undefined,
      expectedResult,
    );
  }

  /**
   * Дважды переключает флажок запоминания пользователя.
   * Ожидает включение и последующее отключение исходно снятого флажка.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRememberMeToggle({ expectedResult, loginPage }: LoginFixtures): Promise<void> {
    await loginPage.checkCheckbox(loginPage.rememberMeCheckbox, { not: true });
    await loginPage.click(loginPage.rememberMeLabel);
    await loginPage.checkCheckbox(loginPage.rememberMeCheckbox);
    await loginPage.click(loginPage.rememberMeLabel);

    await loginPage.checkCheckbox(loginPage.rememberMeCheckbox, { not: true }, expectedResult);
  }

  /**
   * Отправляет учётные данные при подготовленном отказе API.
   * Ожидает один запрос и сообщение сервера у поля без перехода со страницы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRejectedLoginMessage({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    loginPage.trackRequests(loginPage.page, LOGIN_DATA.request);
    await loginPage.mockLoginResponse(400, LOGIN_DATA.rejectedResponse);
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.invalidEmail, { sensitive: true });
    await loginPage.fill(loginPage.passwordInput, LOGIN_DATA.invalidPassword, { sensitive: true });
    await loginPage.click(loginPage.logInButton);

    await loginPage.checkTextContains(
      loginPage.getFieldError('email'),
      LOGIN_DATA.rejectedResponse.message,
    );
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl);
    await loginPage.checkRequestCount(loginPage.page, LOGIN_DATA.request, 1, expectedResult);
  }

  /**
   * Отправляет заполненную веб-форму клавишей Enter при подготовленном отказе API.
   * Ожидает один запрос авторизации и сообщение сервера у поля.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkLoginWithEnter({ expectedResult, loginPage }: LoginFixtures): Promise<void> {
    loginPage.trackRequests(loginPage.page, LOGIN_DATA.request);
    await loginPage.mockLoginResponse(400, LOGIN_DATA.rejectedResponse);
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.invalidEmail, { sensitive: true });
    await loginPage.fill(loginPage.passwordInput, LOGIN_DATA.invalidPassword, { sensitive: true });
    await loginPage.press(loginPage.passwordInput, 'Enter');

    await loginPage.checkTextContains(
      loginPage.getFieldError('email'),
      LOGIN_DATA.rejectedResponse.message,
    );
    await loginPage.checkRequestCount(loginPage.page, LOGIN_DATA.request, 1, expectedResult);
  }

  /**
   * Отправляет заполненную форму при подготовленном ответе API со статусом 503.
   * Ожидает диалог ошибки и один запрос с правильным методом, токеном и полями тела.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkLoginApiOutage({ expectedResult, loginPage }: LoginFixtures): Promise<void> {
    loginPage.trackRequests(loginPage.page, LOGIN_DATA.request);
    await loginPage.mockLoginResponse(503, {});
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.invalidEmail, { sensitive: true });
    await loginPage.fill(loginPage.passwordInput, LOGIN_DATA.invalidPassword, { sensitive: true });
    await loginPage.click(loginPage.logInButton);

    await loginPage.checkVisibility(loginPage.serverErrorTitle);
    await loginPage.checkVisibility(loginPage.serverErrorDescription);
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl);
    await loginPage.checkRequestCount(loginPage.page, LOGIN_DATA.request, 1);
    await loginPage.checkRequestMethod(LOGIN_DATA.request.method);
    await loginPage.checkRequestHeader(LOGIN_DATA.tokenHeader, LOGIN_DATA.tokenPattern);
    await loginPage.checkRequestBodyKeys(LOGIN_DATA.requestBodyKeys, expectedResult);
  }

  /**
   * Открывает восстановление пароля и возвращается на страницу входа.
   * Ожидает доступное поле восстановления и правильные адреса обеих страниц.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkPasswordRecoveryNavigation({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    const recovery = loginPage.recoveryPage;
    await loginPage.click(loginPage.forgotPasswordLink);
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.recoveryUrl);
    await recovery.checkVisibility(recovery.recoveryInput);
    await recovery.click(recovery.backToLogInLink);

    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl, undefined, expectedResult);
  }

  /**
   * Переходит со страницы входа к созданию учётной записи.
   * Ожидает адрес регистрации и видимое поле электронной почты.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRegistrationNavigation({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    const signUp = loginPage.signUpPage;
    await loginPage.click(loginPage.createLoginLink);

    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.signUpUrl);
    await signUp.checkVisibility(signUp.getField('email'), expectedResult);
  }

  /**
   * Открывает демонстрационный режим по ссылке формы входа.
   * Ожидает переход на адрес эмуляции.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkEmulationNavigation({
    expectedResult,
    loginPage,
  }: LoginFixtures): Promise<void> {
    await loginPage.click(loginPage.emulationLink);

    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.emulationUrl, undefined, expectedResult);
  }

  /**
   * Авторизует выделенную подтверждённую учётную запись при включённом позитивном сценарии.
   * Ожидает успешный ответ и переход со страницы входа.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkConfirmedAccountLogin({
    expectedResult,
    positiveLoginPage: loginPage,
  }: LoginFixtures): Promise<void> {
    loginPage.startResponseTracking();
    await loginPage.fill(loginPage.emailInput, LOGIN_DATA.positiveEmail, { sensitive: true });
    await loginPage.fill(loginPage.passwordInput, LOGIN_DATA.positivePassword, { sensitive: true });
    await loginPage.click(loginPage.logInButton);

    await loginPage.checkResponseStatusInRange(200, 300, LOGIN_DATA.acceptedStatusMessage);
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl, { not: true }, expectedResult);
  }

  /**
   * Отправляет незарегистрированные учётные данные через веб-форму из чеклиста.
   * Ожидает статус 400, подсказку об ошибке и сохранение анонимного состояния без новых cookie.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkUnknownAccountLogin({
    expectedResult,
    anonymousLoginPage: loginPage,
  }: LoginFixtures): Promise<void> {
    const anonymousIdentity = loginPage.getAnonymousIdentity();
    await loginPage.checkVisibility(loginPage.emailInput);
    await loginPage.checkVisibility(loginPage.passwordInput);
    await loginPage.checkVisibility(loginPage.logInButton);
    await loginPage.snapshotCookies();
    loginPage.startResponseTracking();
    await loginPage.fill(loginPage.emailInput, anonymousIdentity.email, { sensitive: true });
    await loginPage.fill(loginPage.passwordInput, anonymousIdentity.password, { sensitive: true });
    await loginPage.click(loginPage.logInButton);
    await loginPage.checkResponseStatus(400);
    await loginPage.checkResponseErrorMessage(LOGIN_DATA.rejectedResponse.message);
    await loginPage.checkAnonymousCookies();
    await loginPage.checkUnchangedCookieCount();
    await loginPage.checkResponseHeaderAbsent('set-cookie');
    await loginPage.checkUrl(loginPage.page, LOGIN_DATA.loginUrl);
    await loginPage.checkVisibility(loginPage.emailError.errorIconImage);
    await loginPage.checkAttribute(
      loginPage.emailError.errorIconImage,
      'src',
      LOGIN_DATA.errorIconSource,
    );
    await loginPage.click(loginPage.emailError.errorIconImage);

    await loginPage.checkVisibility(loginPage.emailError.errorTipContent);
    await loginPage.checkText(
      loginPage.emailError.errorTipContent,
      LOGIN_DATA.rejectedResponse.message,
      expectedResult,
    );
  }

  /** Настраивает незарегистрированные учётные данные, подготовленные фикстурой через API.
   * @param identity Учётные данные с подтверждённым отказом сервера во входе.
   */
  setAnonymousIdentity(identity: AnonymousIdentity): void {
    this.anonymousIdentity = identity;
  }

  /** Возвращает подготовленные незарегистрированные учётные данные или сообщает об отсутствующем предусловии. */
  private getAnonymousIdentity(): AnonymousIdentity {
    if (!this.anonymousIdentity)
      throw new Error('Для проверки неизвестного аккаунта требуется anonymousLoginPage');
    return this.anonymousIdentity;
  }
}
