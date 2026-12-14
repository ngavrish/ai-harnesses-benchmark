import { AppsTypeFilterPage } from '../pages/AppsTypeFilterPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { APPS_TYPE_FILTER as data } from './appsTypeFilter.js';

/**
 * Фикстура кейса AA-901314-001: Preconditions до теста и Cleanup после него.
 * Данные стенда кейс не меняет; Cleanup сбрасывает фильтр по типу приложения.
 */
export const test = defineTest.extend<{ appsTypeFilterPage: AppsTypeFilterPage }>({
  /**
   * Входит администратором, открывает вкладку "APPS" с версиями другого приложения,
   * после теста сбрасывает фильтр приложения.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  appsTypeFilterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const filterPage = new AppsTypeFilterPage(page);
    try {
      await filterPage.prepareCase();
      await use(filterPage);
    } finally {
      await filterPage.resetApplicationFilter();
    }
  },
});
