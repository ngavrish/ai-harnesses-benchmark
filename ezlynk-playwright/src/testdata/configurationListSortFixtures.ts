import { ConfigurationListSortPage } from '../pages/ConfigurationListSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATION_LIST_SORT as data } from './configurationListSort.js';

/**
 * Фикстура кейса AA-900629-001: Preconditions до теста и Cleanup (исходная сортировка) после него.
 */
export const test = defineTest.extend<{ configurationListSortPage: ConfigurationListSortPage }>({
  /**
   * Входит техником A, открывает "Configurations", запоминает исходную сортировку и после теста
   * возвращает её.
   * @param fixtures — Браузерная страница техника.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  configurationListSortPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sortPage = new ConfigurationListSortPage(page);
    try {
      await sortPage.prepareCase();
      await use(sortPage);
    } finally {
      await sortPage.restoreSort();
    }
  },
});
