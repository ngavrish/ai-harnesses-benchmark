import { test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { LoginApiClient, LoginApiError } from '../api/LoginApiClient.js';
import { createRunEmail } from '../testdata/runData.js';
import { UNREGISTERED_LOGIN_TOOLTIP as data } from '../testdata/unregisteredLoginTooltip.js';
import { LoginPage } from './LoginPage.js';

type UnregisteredLoginTooltipFixtures = Parameters<
  Parameters<typeof import('../testdata/unregisteredLoginTooltipFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" кейса AA-900013-003: вход с незарегистрированным Email
 * и тултип иконки (!) в поле "Email".
 * Email кейса — адрес прогона +aa900013-3-<метка прогона>, который в AA не регистрируется.
 */
export class UnregisteredLoginTooltipPage extends LoginPage {
  private readonly loginApi: LoginApiClient;
  readonly email: string;

  /**
   * Связывает страницу входа с браузером и API входа.
   * @param page Браузерная страница теста.
   * @param request HTTP-контекст Playwright для проверки, что Email не зарегистрирован.
   */
  constructor(page: Page, request: APIRequestContext) {
    super(page, new URL('/account/login', data.baseUrl).href);
    this.loginApi = new LoginApiClient(request, data.baseUrl);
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
   * @returns Код ошибки ("401.0.10" — неверные Email и пароль) или "ok".
   */
  async readLoginErrorCode(): Promise<string> {
    const response = await this.loginApi.submit({ email: this.email, password: data.password });
    if (response.ok()) return data.loginOk;
    return LoginApiError.parse(await response.json()).error;
  }

  /**
   * Preconditions: Email кейса не зарегистрирован (вход отклоняется как неверные Email и пароль),
   * страница "LOG IN TO EZ LYNK" открыта без авторизации.
   */
  async prepareCase(): Promise<void> {
    const loginCode =
      await test.step(`Отправить вход для проверки незарегистрированного Email [адрес=${this.email}]`, () =>
        this.readLoginErrorCode());
    if (loginCode !== data.wrongCredentialsError) {
      throw new Error(
        `Email ${this.email} не в состоянии "не зарегистрирован": код входа ${loginCode}`,
      );
    }
    await test.step(`Открыть страницу входа [адрес=${this.url}]`, async () => {
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.emailInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Читает HTTP-статус запроса данных сессии в браузерном контексте теста.
   * @returns Статус GET /api/web-application/operation/info.
   */
  readSessionInfoStatus(): Promise<number> {
    return test.step(`Отправить запрос данных сессии [адрес=${data.api.operationInfo}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.operationInfo, data.baseUrl).href,
      );
      return response.status();
    });
  }

  /**
   * Сценарий AA-900013-003: вход с незарегистрированным Email не создаёт сессию, в поле "Email"
   * появляется иконка (!), по нажатию на неё — тултип о проверке Email и пароля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUnregisteredLoginTooltip({
    unregisteredLoginTooltipPage: login,
    expectedResult,
  }: UnregisteredLoginTooltipFixtures): Promise<void> {
    await login.checkVisibility(
      [login.emailInput, login.passwordInput, login.logInButton],
      data.expected.form,
    );

    // Шаги 1–2: Email и Password.
    await login.fill(login.emailInput, login.email);
    await login.fill(login.passwordInput, data.password, { sensitive: true });

    // Шаг 3: Log in — сервер отказывает во входе незарегистрированному Email.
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
      data.wrongCredentialsError,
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
