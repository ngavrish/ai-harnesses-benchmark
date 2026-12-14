import { ServerInfoAatoolVersionPage } from '../pages/ServerInfoAatoolVersionPage.w5.js';
import { test as defineTest } from '../uiFixtures.js';
import { SERVER_INFO_AATOOL_VERSION as data } from './serverInfoAatoolVersion.w5.js';

/**
 * Фикстура кейса AA-901250-001: Preconditions до теста. Данные не изменяются, очистка не требуется.
 */
export const test = defineTest.extend<{
  serverInfoAatoolVersionPage: ServerInfoAatoolVersionPage;
}>({
  /**
   * Открывает "Server Information" администратором.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  serverInfoAatoolVersionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const serverInfoPage = new ServerInfoAatoolVersionPage(page);
    await serverInfoPage.prepareCase();
    await use(serverInfoPage);
  },
});
