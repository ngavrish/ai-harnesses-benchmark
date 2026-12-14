import { EcuProfileOwnerFilterPage } from '../pages/EcuProfileOwnerFilterPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OWNER_FILTER } from './ecuProfileOwnerFilter.js';

/**
 * Фикстура кейса AA-900281-001: вход техником A, 2 папки кейса в корне DRAFT папки Cal ID, проверка
 * данных и открытая папка Cal ID PUBLIC до теста; сброс фильтра "Owner" и удаление папок после.
 */
export const test = defineTest.extend<{ ownerFilterPage: EcuProfileOwnerFilterPage }>({
  /**
   * Готовит данные и страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и 8 загрузок списка.
   */
  ownerFilterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OWNER_FILTER.testTimeoutMs);
    const ownerFilterPage = new EcuProfileOwnerFilterPage(page);
    let prepareError: unknown;
    try {
      await ownerFilterPage.prepareOwnerCase();
      await use(ownerFilterPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => ownerFilterPage.clearOwnerFilters(),
        () => ownerFilterPage.deleteOwnerCaseFolders(),
      ]);
    }
  },
});
