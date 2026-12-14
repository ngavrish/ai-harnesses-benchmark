import { DemoMapEditFavoritesSearchPage } from '../pages/DemoMapEditFavoritesSearchPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_MAP_EDIT_FAVORITES_SEARCH } from './demoMapEditFavoritesSearch.js';

/**
 * Фикстура кейса AA-900755-001: вход техником A, demo-профиль через "+ New" → "View demo", прямая
 * ссылка открыта и DISCLAIMER принят до теста; очистка поиска, исключение мапы из избранного, возврат
 * значений ячеек и "Exit" после теста даже при ошибке.
 */
export const test = defineTest.extend<{ demoMapPage: DemoMapEditFavoritesSearchPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: создание demo-профиля и пять правок мап дольше минуты.
   */
  demoMapPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(DEMO_MAP_EDIT_FAVORITES_SEARCH.testTimeoutMs);
    const demoMapPage = new DemoMapEditFavoritesSearchPage(page);
    let prepareError: unknown;
    try {
      await demoMapPage.prepareCase();
      await use(demoMapPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoMapPage.cleanUpCase(),
      ]);
    }
  },
});
