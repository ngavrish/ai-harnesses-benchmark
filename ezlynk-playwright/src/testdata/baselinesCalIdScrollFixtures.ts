import { BaselinesCalIdScrollPage } from '../pages/BaselinesCalIdScrollPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { BASELINES_CAL_ID_SCROLL as data } from './baselinesCalIdScroll.js';

/**
 * Фикстура кейса AA-901170-001: Preconditions до теста. Данные кейс не меняет,
 * поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ baselinesCalIdScrollPage: BaselinesCalIdScrollPage }>({
  /**
   * Входит администратором, открывает вкладку "BASELINES" и фиксирует порядок записей
   * списка Cal ID до прокрутки.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  baselinesCalIdScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const scrollPage = new BaselinesCalIdScrollPage(page);
    await scrollPage.prepareCase();
    await use(scrollPage);
  },
});
