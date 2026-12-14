import type { FrameworkConfig } from '../config.js';
import type { LoginPage } from '../pages/LoginPage.w5-1.js';
import type { AndroidLoginScreen } from './AndroidLoginScreen.w5-1.js';
import type { LoginApiClient } from '../api/LoginApiClient.js';
import type { AnonymousIdentity } from '../api/AuthScenarioApi.js';
import { MOBILE_AUTH } from '../testdata/mobileAuth.js';

type UmbrellaContext = {
  loginPage: LoginPage;
  apiClient: ApiClient;
  config: FrameworkConfig;
  umbrellaExpectation: { path: string; response: Record<string, unknown> };
};
type AuthenticationContext = {
  loginPage: LoginPage;
  loginApi: LoginApiClient;
  anonymousIdentity: AnonymousIdentity;
  screen: AndroidLoginScreen;
};
import type { MobileSession } from '../mobile/session.js';
import { expect, test } from '@playwright/test';
import { ApiClient, JsonObject } from '../api/ApiClient.js';
import { ScreenObject } from './ScreenObject.js';

type MobileFixtures = Parameters<
  Parameters<typeof import('../testdata/uiScenarioFixtures.w5-1.js').mobileTest>[2]
>[0];
type UmbrellaFixtures = Parameters<
  Parameters<typeof import('../testdata/uiScenarioFixtures.w5-1.js').umbrellaTest>[2]
>[0];
type AuthenticationFixtures = Parameters<
  Parameters<typeof import('../testdata/uiScenarioFixtures.w5-1.js').authenticationTest>[2]
>[0];

/** Product-specific locators can be added after the iOS build and UI contracts are supplied. */
export class AppScreen extends ScreenObject {
  private umbrellaContext?: UmbrellaContext;
  private authenticationContext?: AuthenticationContext;

  /**
   * Связывает общие проверки экрана с текущей мобильной сессией.
   * @param session — Сессия Appium с выделенным устройством.
   */
  constructor(private readonly session: MobileSession) {
    super(session.driver);
  }

  /**
   * Читает идентификатор текущей мобильной сессии.
   * @returns Идентификатор сессии Appium.
   */
  get sessionId() {
    return this.session.id;
  }

  /**
   * Выполняет команду получения размеров окна и записывает проверку доступности сессии в отчёт.
   * @returns Размеры и положение окна текущей сессии.
   */
  ping() {
    return test.step(`Проверить доступность мобильной сессии [идентификатор=${this.session.id}]`, () =>
      this.driver.getWindowRect());
  }

  /**
   * Проверяет, что мобильная сессия сохранила исходный идентификатор.
   * @param expected — Идентификатор, сохранённый до действий сценария.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkSessionId(expected: string, expectedResult?: string) {
    return this.recordCheck(
      `Проверить сохранение мобильной сессии [идентификатор=${expected}]`,
      async () => {
        expect(this.session.id).toBe(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет наличие непустого идентификатора активной мобильной сессии.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkSessionIdPresence(expectedResult?: string) {
    return this.recordCheck(
      `Проверить наличие идентификатора мобильной сессии [устройство=${this.session.slot.id}]`,
      async () => {
        expect(this.session.id).toBeTruthy();
      },
      expectedResult,
    );
  }

  /**
   * Отправляет GET-запрос, разбирает JSON и проверяет ожидаемые поля ответа.
   * @param client — Клиент API проверяемого стенда.
   * @param path — Путь GET-запроса.
   * @param expected — Ожидаемое подмножество полей JSON-ответа.
   * @param expectedResult Текст поля expected для итогового шага; без него сохраняется описание проверки.
   */
  checkApiResponse(
    client: ApiClient,
    path: string,
    expected: Record<string, unknown>,
    expectedResult?: string,
  ) {
    return this.recordCheck(
      `Проверить ответ API GET [путь=${path}, ожидается=${JSON.stringify(expected)}]`,
      async () => {
        expect(await client.get(path, JsonObject)).toMatchObject(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет доступность установленного приложения через мобильную сессию.
   * Ожидает непустое дерево интерфейса и идентификатор сессии.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkApplicationAvailable({
    expectedResult,
    appScreen,
  }: MobileFixtures): Promise<void> {
    await appScreen.checkSourceContent();
    await appScreen.checkSessionIdPresence(expectedResult);
  }

  /**
   * Проверяет мобильное приложение, веб-страницу и настроенный API в одном сценарии.
   * Ожидает доступные интерфейсы, заданный ответ API и сохранение мобильной сессии.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkWebApiAndMobileSession({
    expectedResult,
    appScreen,
  }: UmbrellaFixtures): Promise<void> {
    const { loginPage, apiClient, config, umbrellaExpectation } = appScreen.getUmbrellaContext();
    const originalSessionId = appScreen.sessionId;
    await appScreen.checkSourceContent();
    await loginPage.checkTitle(loginPage.page, config.webExpectedTitle);
    await appScreen.checkApiResponse(
      apiClient,
      umbrellaExpectation.path,
      umbrellaExpectation.response,
    );
    await appScreen.ping();

    await appScreen.checkSessionId(originalSessionId);
    await appScreen.checkSourceContent(expectedResult);
  }

  /**
   * Проверяет отказ незарегистрированному пользователю через Android, Web и отдельный API-контекст.
   * Ожидает согласованный отказ без веб-сессии и сохранение исходной мобильной сессии.
   * @param fixtures Объекты страницы или экрана и expectedResult из исходного сценария.
   */
  static async checkRejectedLoginAcrossChannels({
    expectedResult,
    appScreen,
  }: AuthenticationFixtures): Promise<void> {
    const { loginPage, loginApi, anonymousIdentity, screen } = appScreen.getAuthenticationContext();
    const sessionId = appScreen.sessionId;

    await screen.fill(screen.signinEmailEditText, anonymousIdentity.email);
    await screen.fill(screen.signinPasswordEditText, anonymousIdentity.password);
    await screen.click(screen.progressMenuTitle);
    await screen.checkText(screen.textInputError, MOBILE_AUTH.errors.unknownAccount);

    loginPage.startResponseTracking();
    await loginPage.fill(loginPage.emailInput, anonymousIdentity.email, { sensitive: true });
    await loginPage.fill(loginPage.passwordInput, anonymousIdentity.password, {
      sensitive: true,
    });
    await loginPage.click(loginPage.logInButton);
    await loginPage.checkResponseStatus(400);
    await loginPage.checkResponseErrorMessage('Please check your email address and password');
    await loginPage.emailError.click(loginPage.emailError.errorTipIcon);
    await loginPage.emailError.checkVisibility(loginPage.emailError.errorTipContent);
    await loginPage.checkUrl(loginPage.page, /\/account\/login$/);
    await loginPage.checkAnonymousCookies();

    await loginPage.submitApi(loginApi, anonymousIdentity);
    await loginPage.checkResponseStatus(400);
    await loginPage.checkResponseErrorCode(/^401\./);
    await loginPage.checkResponseHeaderAbsent('set-cookie');

    await appScreen.ping();
    await appScreen.checkSessionId(sessionId);
    await screen.checkText(screen.signinEmailEditText, anonymousIdentity.email);
    await screen.checkText(screen.textInputError, MOBILE_AUTH.errors.unknownAccount);
    await screen.checkVisibility(screen.progressMenuTitle, expectedResult);
  }

  /** Сохраняет зависимости проверки Web, API и мобильной сессии.
   * @param context Страница, API-клиент, конфигурация и ожидаемый ответ стенда.
   */
  setUmbrellaContext(context: UmbrellaContext): void {
    this.umbrellaContext = context;
  }

  /** Возвращает зависимости сквозной проверки или сообщает об отсутствующем предусловии. */
  private getUmbrellaContext(): UmbrellaContext {
    if (!this.umbrellaContext) throw new Error('Для сквозной проверки требуется umbrellaTest');
    return this.umbrellaContext;
  }

  /** Сохраняет зависимости сквозной проверки отказа во входе.
   * @param context Веб-страница, Android-экран, API-клиент и незарегистрированные учётные данные.
   */
  setAuthenticationContext(context: AuthenticationContext): void {
    this.authenticationContext = context;
  }

  /** Возвращает зависимости отказа во входе или сообщает об отсутствующем предусловии. */
  private getAuthenticationContext(): AuthenticationContext {
    if (!this.authenticationContext)
      throw new Error('Для сквозной проверки входа требуется authenticationTest');
    return this.authenticationContext;
  }
}
