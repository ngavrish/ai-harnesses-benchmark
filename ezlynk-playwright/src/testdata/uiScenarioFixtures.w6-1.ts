import { createCaseMetadata, formatChecklistTitle } from '../reporting/traceability.js';
import { MOBILE_AUTH } from './mobileAuth.js';

/**
 * Создаёт данные и название сценария проверки некорректного адреса.
 * @param email — Некорректное значение поля электронной почты.
 * @returns Значение адреса и описание ожидаемой ошибки формата.
 */
function createInvalidEmail(email: string) {
  return { email, title: `invalid email ${JSON.stringify(email)} shows format validation` };
}
/**
 * Создаёт данные сценария проверки граничного значения адреса.
 * @param entry — Пара из описания граничного случая и значения адреса.
 * @returns Значение адреса и название проверки локальной валидации.
 */
function createBoundaryEmail([name, email]: readonly [string, string]) {
  return { email, title: `${name} email is rejected locally` };
}

export const MOBILE_SCENARIOS = {
  appDetails: process.env.MOBILE_CASE_ID
    ? createCaseMetadata(process.env.MOBILE_CASE_ID)
    : { tag: ['@unmapped'] },
  invalidEmails: {
    empty: createInvalidEmail(MOBILE_AUTH.invalidEmails[0]),
    missingAt: createInvalidEmail(MOBILE_AUTH.invalidEmails[1]),
    missingDomain: createInvalidEmail(MOBILE_AUTH.invalidEmails[2]),
    missingLocalPart: createInvalidEmail(MOBILE_AUTH.invalidEmails[3]),
    embeddedSpace: createInvalidEmail(MOBILE_AUTH.invalidEmails[4]),
  },
  boundaryEmails: {
    whitespace: createBoundaryEmail(MOBILE_AUTH.boundaryEmails[0]),
    overlong: createBoundaryEmail(MOBILE_AUTH.boundaryEmails[1]),
  },
};
export const UMBRELLA_SCENARIO = {
  title: process.env.UMBRELLA_CASE_ID
    ? formatChecklistTitle(
        process.env.UMBRELLA_CASE_ID,
        'mobile → deployed web → API → same mobile session',
      )
    : 'mobile → deployed web → API → same mobile session',
  details: process.env.UMBRELLA_CASE_ID
    ? createCaseMetadata(process.env.UMBRELLA_CASE_ID)
    : { tag: ['@unmapped'] },
};

import type { AndroidLoginScreen } from '../screens/AndroidLoginScreen.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { runWithMobileKeepalive } from '../mobile/keepalive.js';
import { loadUmbrellaExpectation } from '../config/umbrella.js';

const mobileUnavailable = !process.env.MOBILE_SLOTS_JSON || process.env.MOBILE_SLOTS_JSON === '[]';

export const mobileTest = defineTest.extend<{
  _mobileConfiguration: void;
  anonymousAndroidLogin: AndroidLoginScreen;
}>({
  /** Передаёт мобильному экрану незарегистрированные учётные данные с подтверждённым отказом API. */
  anonymousAndroidLogin: async ({ androidLogin, anonymousIdentity }, use) => {
    androidLogin.setAnonymousIdentity(anonymousIdentity);
    await use(androidLogin);
  },
  _mobileConfiguration: [
    async ({}, use) => {
      defineTest.skip(mobileUnavailable, 'Set MOBILE_SLOTS_JSON');
      await use();
    },
    { auto: true },
  ],
});
export const journeyTest = defineTest.extend({
  /**
   * Поддерживает сессию Appium активной, пока сквозной тест выполняет веб- и API-шаги.
   * @param fixtures — Мобильная сессия и период поддержания соединения.
   * @param use — Выполняет сквозной тест в исходной сессии.
   */
  mobileSession: async ({ mobileSession, config }, use) => {
    await runWithMobileKeepalive(
      () => mobileSession.driver.getWindowRect(),
      config.mobileKeepaliveIntervalSec * 1000,
      async () => use(mobileSession),
    );
  },
});
export const umbrellaTest = journeyTest.extend<{
  _umbrellaConfiguration: void;
  umbrellaExpectation: { path: string; response: Record<string, unknown> };
}>({
  /** Передаёт мобильному объекту зависимости сквозной проверки без действий сценария. */
  appScreen: async ({ appScreen, loginPage, apiClient, config, umbrellaExpectation }, use) => {
    appScreen.setUmbrellaContext({ loginPage, apiClient, config, umbrellaExpectation });
    await use(appScreen);
  },
  _umbrellaConfiguration: [
    async ({}, use) => {
      defineTest.skip(
        mobileUnavailable ||
          !process.env.WEB_BASE_URL ||
          !process.env.API_BASE_URL ||
          !process.env.API_SMOKE_PATH,
        'Set mobile slots and deployed web/API endpoints for an umbrella run',
      );
      await use();
    },
    { auto: true },
  ],
  /**
   * Проверяет обязательный путь API и загружает ожидаемые поля ответа для сквозного теста.
   * @param fixtures — Конфигурация API стенда.
   * @param use — Передаёт тесту путь запроса и ожидаемый ответ.
   */
  umbrellaExpectation: async ({ config }, use) => {
    if (!config.apiSmokePath) throw new Error('API_SMOKE_PATH is required for an umbrella run');
    await use({ path: config.apiSmokePath, response: loadUmbrellaExpectation() });
  },
});

export const authenticationTest = journeyTest.extend({
  /** Передаёт объекту мобильной сессии зависимости сквозной проверки отказа во входе. */
  appScreen: async ({ appScreen, loginPage, loginApi, anonymousIdentity, androidLogin }, use) => {
    appScreen.setAuthenticationContext({
      loginPage,
      loginApi,
      anonymousIdentity,
      screen: androidLogin,
    });
    await use(appScreen);
  },
});
