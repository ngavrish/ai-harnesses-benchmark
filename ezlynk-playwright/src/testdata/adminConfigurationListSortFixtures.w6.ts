import { AdminConfigurationListSortPage } from '../pages/AdminConfigurationListSortPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { ADMIN_CONFIGURATION_LIST_SORT as data } from './adminConfigurationListSort.js';

/**
 * Фикстура кейса AA-901173-001: до теста (Preconditions) входит администратором на вкладку
 * "CONFIGURATIONS" и фиксирует исходную сортировку и набор конфигураций; после теста (Cleanup)
 * возвращает исходную сортировку.
 */
export const test = defineTest.extend<{
  adminConfigurationListSortPage: AdminConfigurationListSortPage;
}>({
  /**
   * Готовит вкладку "CONFIGURATIONS" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  adminConfigurationListSortPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sortPage = new AdminConfigurationListSortPage(page);
    try {
      await sortPage.prepareCase();
      await use(sortPage);
    } finally {
      await sortPage.restoreSort();
    }
  },
});
