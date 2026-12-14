import { DriverFirstLoginPage } from '../pages/DriverFirstLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { DRIVER_FIRST_LOGIN as data } from './driverFirstLogin.js';

/**
 * Фикстура кейса AA-900050-005: до теста (Preconditions) открывает "LOG IN TO EZ LYNK" в новом профиле
 * браузера; после теста (Cleanup) выходит из аккаунта и очищает cookie.
 */
export const test = defineTest.extend<{
  driverFirstLoginPage: DriverFirstLoginPage;
}>({
  /**
   * Готовит страницу входа драйвера кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на вход и загрузку страниц.
   */
  driverFirstLoginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const driverPage = new DriverFirstLoginPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await driverPage.prepareCase();
      await use(driverPage);
    } finally {
      await driverPage.cleanUpCase();
    }
  },
});
