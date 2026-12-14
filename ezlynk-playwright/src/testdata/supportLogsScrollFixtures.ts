import { SupportLogsScrollPage } from '../pages/SupportLogsScrollPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { SUPPORT_LOGS_SCROLL as data } from './supportLogsScroll.js';

/**
 * Фикстура кейса AA-901166-001: Preconditions до теста. Данные кейс не меняет,
 * поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ supportLogsScrollPage: SupportLogsScrollPage }>({
  /**
   * Входит администратором и открывает страницу "Mobile and AA Logs" в окне, где список логов
   * не помещается в видимую область, а прокрутка находится в начале списка.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  supportLogsScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const scrollPage = new SupportLogsScrollPage(page);
    await scrollPage.prepareCase();
    await use(scrollPage);
  },
});
