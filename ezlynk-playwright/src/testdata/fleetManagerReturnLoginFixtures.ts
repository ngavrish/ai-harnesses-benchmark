import { FleetManagerReturnLoginPage } from '../pages/FleetManagerReturnLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FLEET_MANAGER_RETURN_LOGIN as data } from './fleetManagerReturnLogin.js';

/**
 * Фикстура кейса AA-900056-002: до теста (Preconditions) в контексте браузера теста регистрирует
 * и подтверждает логин, выбирает портал флит-менеджера и выходит из аккаунта с сохранением cookie;
 * после теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  fleetManagerReturnLoginPage: FleetManagerReturnLoginPage;
}>({
  /**
   * Готовит страницу входа флит-менеджера кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  fleetManagerReturnLoginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const returnLoginPage = new FleetManagerReturnLoginPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await returnLoginPage.prepareReturnLogin();
      await use(returnLoginPage);
    } finally {
      await returnLoginPage.cleanCase();
    }
  },
});
