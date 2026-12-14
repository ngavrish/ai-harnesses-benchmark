import {
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import { LoginApiClient, LoginApiError } from '../api/LoginApiClient.js';
import { createRunEmail } from '../testdata/runData.js';
import { UNCONFIRMED_LOGIN_TOOLTIP as data } from '../testdata/unconfirmedLoginTooltip.js';
import { LoginPage } from './LoginPage.js';
import { SignUpPage } from './SignUpPage.js';

type UnconfirmedLoginTooltipFixtures = Parameters<
  Parameters<typeof import('../testdata/unconfirmedLoginTooltipFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" кейса AA-900013-002: вход неподтверждённым аккаунтом
 * и тултип иконки (!) в поле "Email".
 * Email кейса — новый адрес прогона +aa900013-2-<метка прогона>, который Preconditions регистрируют
 * на странице "Create a login" без подтверждения.
 */
export class UnconfirmedLoginTooltipPage extends LoginPage {
  private readonly loginApi: LoginApiClient;
  readonly email: string;

  /**
   * Связывает страницу входа с браузером и API входа.
   * @param page Браузерная страница теста.
   * @param request HTTP-контекст Playwright для проверки состояния аккаунта через API входа.
   */
  constructor(page: Page, request: APIRequestContext) {
    super(page, new URL('/account/login', data.credentials.baseUrl).href);
    this.loginApi = new LoginApiClient(request, data.credentials.baseUrl);
    this.email = createRunEmail(data.emailTag);
  }

  /**
   * Находит иконку (!) в поле "Email".
   * @returns Локатор изображения иконки ошибки.
   */
  get emailErrorIcon(): Locator {
    return this.emailError.errorIconImage;
  }

  /**
   * Находит тултип иконки (!) поля "Email".
   * @returns Локатор содержимого тултипа.
   */
  get emailErrorTooltip(): Locator {
    return this.emailError.errorTipContent;
  }

  /**
   * Читает код ошибки ответа POST /api/account/login для Email и пароля кейса.
   * @returns Код ошибки ("401.0.6" — аккаунт не подтверждён) или "ok".
   */
  async readLoginErrorCode(): Promise<string> {
    const response = await this.loginApi.submit({
      email: this.email,
      password: data.credentials.password,
    });
    if (response.ok()) return data.loginOk;
    return LoginApiError.parse(await response.json()).error;
  }

  /**
   * Открывает страницу входа и дожидается поля "Email".
   */
  async openLogin(): Promise<void> {
    await test.step(`Открыть страницу входа [адрес=${this.url}]`, async () => {
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Preconditions: регистрирует Email кейса через "Create a login" (Proceed, Accept, Accept)
   * в отдельном браузерном контексте; ссылка из письма не открывается, аккаунт остаётся неподтверждённым.
   * @param browser Браузер теста для отдельного контекста.
   */
  async registerCaseEmail(browser: Browser): Promise<void> {
    await test.step(`Выполнить регистрацию неподтверждённого аккаунта [адрес=${this.email}]`, async () => {
      const context = await browser.newContext();
      try {
        const signUp = new SignUpPage(await context.newPage(), data.credentials.baseUrl);
        await signUp.goto(signUp.page, signUp.url);
        await signUp.fill(signUp.getField('email'), this.email);
        await signUp.fill(signUp.getField('password'), data.credentials.password, {
          sensitive: true,
        });
        await signUp.fill(signUp.getField('confirmPassword'), data.credentials.password, {
          sensitive: true,
        });
        await signUp.click(signUp.proceedButton);
        for (const title of [data.termsTitle, data.privacyTitle]) {
          await signUp.waitFor(
            signUp.page
              .locator('app-modal-fullscreen .dialog-fullscreen')
              .filter({ has: signUp.page.locator('app-legal-document-title', { hasText: title }) }),
          );
          await signUp.waitFor(signUp.renderedLegalDocumentFrame);
          await signUp.scrollToBottom(signUp.legalDocumentContent);
          const response =
            title === data.privacyTitle
              ? signUp.waitForResponse(signUp.page, (r) => r.url().includes(data.api.signUp))
              : undefined;
          await signUp.click(signUp.acceptButton);
          await response;
        }
        await signUp.waitFor(signUp.page.getByText(data.checkEmailHeader));
      } finally {
        await context.close();
      }
    });
  }

  /**
   * Preconditions: неподтверждённый аккаунт для Email кейса и открытая без авторизации
   * страница "LOG IN TO EZ LYNK".
   * @param browser Браузер теста (регистрация идёт в отдельном контексте).
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.registerCaseEmail(browser);
    const loginCode =
      await test.step(`Отправить вход для проверки неподтверждённого аккаунта [адрес=${this.email}]`, () =>
        this.readLoginErrorCode());
    if (loginCode !== data.unconfirmedLoginError) {
      throw new Error(
        `Аккаунт ${this.email} не в состоянии "не подтверждён": код входа ${loginCode}`,
      );
    }
    await this.openLogin();
  }

  /**
   * Читает HTTP-статус запроса данных сессии в браузерном контексте теста.
   * @returns Статус GET /api/web-application/operation/info.
   */
  readSessionInfoStatus(): Promise<number> {
    return test.step(`Отправить запрос данных сессии [адрес=${data.api.operationInfo}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.operationInfo, data.credentials.baseUrl).href,
      );
      return response.status();
    });
  }

  /**
   * Сценарий AA-900013-002: вход неподтверждённым аккаунтом не создаёт сессию, в поле "Email"
   * появляется иконка (!), по нажатию на неё — тултип о подтверждении Email.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUnconfirmedLoginTooltip({
    unconfirmedLoginTooltipPage: login,
    expectedResult,
  }: UnconfirmedLoginTooltipFixtures): Promise<void> {
    await login.checkVisibility(
      [login.emailInput, login.passwordInput, login.logInButton],
      data.expected.form,
    );

    // Шаги 1–2: Email и Password.
    await login.fill(login.emailInput, login.email);
    await login.fill(login.passwordInput, data.credentials.password, { sensitive: true });

    // Шаг 3: Log in — сервер отказывает во входе неподтверждённому аккаунту.
    const loginResponse = login.waitForResponse(login.page, (response) =>
      response.url().includes(data.api.login),
    );
    await login.click(login.logInButton);
    const response = await loginResponse;
    const loginBody = LoginApiError.safeParse(await response.json());
    await login.checkEqual(
      response.status(),
      data.rejectedLoginStatus,
      'HTTP-статус ответа POST /api/account/login',
      data.expected.noSession,
    );
    await login.checkEqual(
      loginBody.data?.error,
      data.unconfirmedLoginError,
      'Код ошибки ответа POST /api/account/login',
      data.expected.noSession,
    );
    await login.checkEqual(
      await login.readSessionInfoStatus(),
      data.unauthorizedStatus,
      'HTTP-статус GET /api/web-application/operation/info в браузере теста',
      data.expected.noSession,
    );
    await login.checkUrl(login.page, data.loginPath, {}, data.expected.noSession);
    await login.checkVisibility(login.emailErrorIcon, data.expected.icon);
    await login.checkAttribute(
      login.emailErrorIcon,
      'src',
      data.errorIconSource,
      {},
      data.expected.icon,
    );

    // Шаг 4: нажатие на иконку (!) в поле "Email".
    await login.click(login.emailErrorIcon);
    await login.checkVisibility(login.emailErrorTooltip, data.expected.tooltip);
    await login.checkText(login.emailErrorTooltip, data.tooltip, expectedResult);
  }
}
