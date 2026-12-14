import { BaselinesMakeFilterPage } from '../pages/BaselinesMakeFilterPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { BASELINES_MAKE_FILTER as data } from './baselinesMakeFilter.js';

/**
 * Фикстура кейса AA-901176-001: Preconditions до теста, Cleanup — сброс фильтра
 * "Vehicle make" кнопкой "×" после теста.
 */
export const test = defineTest.extend<{ baselinesMakeFilterPage: BaselinesMakeFilterPage }>({
  /**
   * Входит администратором, открывает вкладку "BASELINES", записывает Cal ID производителя
   * и после теста сбрасывает фильтр.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  baselinesMakeFilterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const filterPage = new BaselinesMakeFilterPage(page);
    try {
      await filterPage.prepareCase();
      await use(filterPage);
    } finally {
      await filterPage.resetMakeFilter();
    }
  },
});
