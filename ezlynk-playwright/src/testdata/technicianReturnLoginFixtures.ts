import { TechnicianReturnLoginPage } from '../pages/TechnicianReturnLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { TECHNICIAN_RETURN_LOGIN as data } from './technicianReturnLogin.js';

/**
 * Фикстура кейса AA-900056-001: до теста (Preconditions) готовит подтверждённого техника кейса,
 * выбирает портал техника и выходит из аккаунта с сохранением cookie профиля браузера;
 * после теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения.
 */
export const test = defineTest.extend<{
  technicianReturnLoginPage: TechnicianReturnLoginPage;
}>({
  /**
   * Готовит страницу входа техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  technicianReturnLoginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const returnLoginPage = new TechnicianReturnLoginPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await returnLoginPage.prepareCase();
      await use(returnLoginPage);
    } finally {
      await returnLoginPage.cleanUpCase();
    }
  },
});
