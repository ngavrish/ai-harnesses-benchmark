import { AdminConfigurationListScrollPage } from '../pages/AdminConfigurationListScrollPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { ADMIN_CONFIGURATION_LIST_SCROLL as data } from './adminConfigurationListScroll.js';

/**
 * Фикстура кейса AA-901172-001: Preconditions до теста. Данные кейс не меняет,
 * поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{
  adminConfigurationListScrollPage: AdminConfigurationListScrollPage;
}>({
  /**
   * Входит администратором, открывает вкладку "CONFIGURATIONS" и фиксирует порядок записей
   * до прокрутки и видимые строки.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  adminConfigurationListScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const scrollPage = new AdminConfigurationListScrollPage(page);
    await scrollPage.prepareCase();
    await use(scrollPage);
  },
});
