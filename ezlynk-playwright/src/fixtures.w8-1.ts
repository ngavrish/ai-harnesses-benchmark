import { loadMobileUiConfig } from './config/mobile.js';
import { cleanUpAll } from './testdata/cleanup.js';
import { collectTraceabilityEvidence } from './reporting/traceability.js';
import { test as defineTest } from '@playwright/test';
import { LoginApiClient } from './api/LoginApiClient.js';
import { AccountApiClient } from './api/AccountApiClient.js';
import { AuthScenarioApi, type AnonymousIdentity } from './api/AuthScenarioApi.js';
import { ApiClient } from './api/ApiClient.js';
import { loadConfig, type FrameworkConfig } from './config.js';
import { selectMobileSlot } from './mobile/slots.js';
import { MobileSession, startMobileSession } from './mobile/session.js';
import { SignUpPage } from './pages/SignUpPage.w8-1.js';
import { LoginPage } from './pages/LoginPage.w8-1.js';
import { AndroidLoginScreen } from './screens/AndroidLoginScreen.w8-1.js';
import { AppScreen } from './screens/AppScreen.w8-1.js';

type Fixtures = {
  _caseTrace: void;
  config: FrameworkConfig;
  apiClient: ApiClient;
  loginApi: LoginApiClient;
  accountApi: AccountApiClient;
  authScenarioApi: AuthScenarioApi;
  anonymousIdentity: AnonymousIdentity;
  loginPage: LoginPage;
  signUpPage: SignUpPage;
  mobileSession: MobileSession;
  appScreen: AppScreen;
  androidLogin: AndroidLoginScreen;
  offlineAndroidLogin: AndroidLoginScreen;
};

export const test = defineTest.extend<Fixtures>({
  _caseTrace: [
    async ({}, use, info) => {
      const caseId = info.annotations.find(
        (a) => a.type === 'sourceCaseId' || a.type === 'relatedCaseId',
      )?.description;
      const automationId = info.annotations.find(
        (a) => a.type === 'allure.label.automationId',
      )?.description;
      if (caseId)
        await info.attach('Checklist traceability', {
          body: JSON.stringify(collectTraceabilityEvidence(caseId, automationId), null, 2),
          contentType: 'application/json',
        });
      await use();
    },
    { auto: true },
  ],
  /**
   * Передаёт тесту проверенную конфигурацию окружения.
   * @param fixtures — Неиспользуемые зависимости фикстуры.
   * @param use — Выполняет тест с подготовленной конфигурацией.
   */
  config: async ({}, use) => {
    await use(loadConfig());
  },
  /**
   * Создаёт HTTP-клиент для настроенного API; требует API_BASE_URL.
   * @param fixtures — Конфигурация адреса API и токена.
   * @param use — Выполняет тест с API-клиентом.
   */
  apiClient: async ({ config }, use) => {
    if (!config.apiBaseUrl) throw new Error('API_BASE_URL is required for this test');
    await use(new ApiClient(config.apiBaseUrl, config.apiToken));
  },
  /**
   * Создаёт клиент входа с HTTP-контекстом текущего теста.
   * @param fixtures — HTTP-контекст и адрес веб-стенда.
   * @param use — Выполняет тест с клиентом входа.
   */
  loginApi: async ({ request, config }, use) => {
    if (!config.webBaseUrl) throw new Error('WEB_BASE_URL is required for auth API operations');
    await use(new LoginApiClient(request, config.webBaseUrl));
  },
  /**
   * Создаёт клиент регистрации и операций над аккаунтом для веб-стенда.
   * @param fixtures — HTTP-контекст и адрес веб-стенда.
   * @param use — Выполняет тест с клиентом аккаунта.
   */
  accountApi: async ({ request, config }, use) => {
    if (!config.webBaseUrl) throw new Error('WEB_BASE_URL is required for account API operations');
    await use(new AccountApiClient(request, config.webBaseUrl));
  },
  /**
   * Создаёт объект сценарных проверок API аутентификации.
   * @param fixtures — Клиент входа.
   * @param use — Выполняет тест с объектом проверок.
   */
  authScenarioApi: async ({ loginApi }, use) => {
    await use(new AuthScenarioApi(loginApi));
  },
  /**
   * Подготавливает и проверяет анонимную идентичность для сценария входа.
   * @param fixtures — Объект проверок API аутентификации.
   * @param use — Выполняет тест с подготовленной идентичностью.
   */
  anonymousIdentity: async ({ authScenarioApi }, use) => {
    await use(await authScenarioApi.prepareAnonymousIdentity());
  },
  /**
   * Открывает страницу входа и сохраняет версию сервера из ответа навигации.
   * @param fixtures — Страница браузера и конфигурация стенда.
   * @param use — Выполняет тест с открытым LoginPage.
   */
  loginPage: async ({ page, config }, use) => {
    if (!config.webBaseUrl) throw new Error('WEB_BASE_URL is required for this test');
    const login = new LoginPage(page, config.webBaseUrl);
    const response = await login.goto(page, login.url);
    login.serverVersion = response?.headers()['x-server-version'] ?? '';
    await use(login);
  },
  /**
   * Открывает страницу регистрации на настроенном веб-стенде.
   * @param fixtures — Страница браузера и конфигурация стенда.
   * @param use — Выполняет тест с открытым SignUpPage.
   */
  signUpPage: async ({ page, config }, use) => {
    if (!config.webBaseUrl) throw new Error('WEB_BASE_URL is required for this test');
    const signup = new SignUpPage(page, config.webBaseUrl);
    await signup.goto(page, signup.url);
    await use(signup);
  },
  /**
   * Выделяет устройство текущему воркеру и закрывает сессию Appium после теста, включая ошибочное завершение.
   * @param fixtures — Конфигурация доступных устройств и тайм-аутов.
   * @param use — Выполняет тест в выделенной сессии.
   * @param workerInfo — Индекс параллельного воркера для выбора устройства.
   */
  mobileSession: async ({ config }, use, workerInfo) => {
    const slot = selectMobileSlot(
      config.mobileSlots,
      workerInfo.parallelIndex,
      config.mobileSlotOffset,
    );
    const session = await startMobileSession(slot, config.mobileNewCommandTimeoutSec);
    try {
      await use(session);
    } finally {
      await session.close();
    }
  },
  /**
   * Открывает экран входа Android, сохраняет диагностику ошибки запуска и восстанавливает ориентацию и сеть после теста.
   * @param fixtures — Активная мобильная сессия.
   * @param use — Выполняет тест с экраном входа.
   * @param info — Метаданные теста для вложений диагностики.
   */
  androidLogin: async ({ mobileSession }, use, info) => {
    if (mobileSession.slot.platform !== 'Android')
      throw new Error('Android login fixture requires an Android slot');
    const driver = mobileSession.driver;
    const screen = new AndroidLoginScreen(driver);
    const orientation = await driver.getOrientation();
    const connectivity = mobileSession.slot.udid?.startsWith('emulator-')
      ? ((await driver.execute('mobile: getConnectivity')) as {
          wifi: boolean;
          data: boolean;
          airplaneMode: boolean;
        })
      : undefined;
    try {
      try {
        await screen.open();
      } catch (error) {
        try {
          await info.attach('Android startup screen', {
            body: Buffer.from(await driver.takeScreenshot(), 'base64'),
            contentType: 'image/png',
          });
          await info.attach('Android startup hierarchy', {
            body: await driver.getPageSource(),
            contentType: 'application/xml',
          });
        } catch {
          /* Session teardown must still run if diagnostic capture fails. */
        }
        throw error;
      }
      await use(screen);
    } finally {
      await cleanUpAll([
        ...(connectivity ? [() => driver.execute('mobile: setConnectivity', connectivity)] : []),
        () => driver.setOrientation(orientation),
        () => driver.terminateApp(loadMobileUiConfig().appPackage),
      ]);
    }
  },
  /**
   * Отключает Wi-Fi и мобильные данные выделенного эмулятора; восстановление выполняет исходная фикстура androidLogin.
   * @param fixtures — Экран входа и сессия эмулятора.
   * @param use — Выполняет тест без сетевого соединения.
   */
  offlineAndroidLogin: async ({ androidLogin, mobileSession }, use) => {
    defineTest.skip(
      !mobileSession.slot.udid?.startsWith('emulator-'),
      'Network changes require a dedicated emulator',
    );
    await mobileSession.driver.execute('mobile: setConnectivity', {
      wifi: false,
      data: false,
      airplaneMode: false,
    });
    // androidLogin restores the original connectivity even if setup or assertions fail.
    await use(androidLogin);
  },
  /**
   * Передаёт тесту объект общих проверок текущей мобильной сессии.
   * @param fixtures — Активная мобильная сессия.
   * @param use — Выполняет тест с объектом экрана.
   */
  appScreen: async ({ mobileSession }, use) => {
    await use(new AppScreen(mobileSession));
  },
});

export { expect } from '@playwright/test';
