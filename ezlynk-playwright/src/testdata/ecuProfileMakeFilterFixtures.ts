import { EcuProfileMakeFilterPage } from '../pages/EcuProfileMakeFilterPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MAKE_FILTER as data } from './ecuProfileMakeFilter.js';

/**
 * Фикстура кейса AA-900255-001: Preconditions до теста (вход техником A, стартовая страница
 * "ECU Profiles", марки всех Cal ID обеих вкладок) и Cleanup после теста, в том числе после
 * ошибки: чекбоксы "Vehicle make" снимаются на вкладках DRAFT и PUBLIC.
 */
export const test = defineTest.extend<{ makeFilterPage: EcuProfileMakeFilterPage }>({
  /**
   * Готовит вкладку "PUBLIC (N)" без фильтра; после теста снимает выбранных производителей.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  makeFilterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const makeFilterPage = new EcuProfileMakeFilterPage(page);
    let prepareError: unknown;
    try {
      await makeFilterPage.prepareCase();
      await use(makeFilterPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => makeFilterPage.cleanUp(),
      ]);
    }
  },
});
