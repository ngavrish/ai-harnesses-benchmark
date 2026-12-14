import { EcuMapSearchPage } from '../pages/EcuMapSearchPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_MAP_SEARCH } from './ecuMapSearch.w5.js';

/**
 * Фикстура кейса AA-900745-001: вход техником A, черновая копия профиля, мапа EOM0 в "Favorites" и
 * открытый ECU Editor до теста; очистка поиска, исключение мапы из "Favorites" и удаление копии
 * после теста.
 */
export const test = defineTest.extend<{ mapSearchPage: EcuMapSearchPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: создание копии и открытие редактора бывают дольше минуты.
   */
  mapSearchPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_MAP_SEARCH.testTimeoutMs);
    const mapSearchPage = new EcuMapSearchPage(page);
    let prepareError: unknown;
    try {
      await mapSearchPage.prepareCase();
      await use(mapSearchPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mapSearchPage.cleanUpCase(),
      ]);
    }
  },
});
