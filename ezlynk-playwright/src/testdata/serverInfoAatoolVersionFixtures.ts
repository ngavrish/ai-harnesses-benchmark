import { ServerInfoAatoolVersionPage } from '../pages/ServerInfoAatoolVersionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { SERVER_INFO_AATOOL_VERSION as data } from './serverInfoAatoolVersion.js';

/**
 * Фикстура кейса AA-901250-001: Preconditions до теста. Данные не изменяются, очистка не требуется.
 */
export const test = defineTest.extend<{
  serverInfoAatoolVersionPage: ServerInfoAatoolVersionPage;
}>({
  /**
   * Записывает номер текущей версии AATool и открывает "Server Information" администратором.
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
