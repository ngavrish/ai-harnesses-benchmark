import { GlobalSearchConfigurationResultPage } from '../pages/GlobalSearchConfigurationResultPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { GLOBAL_SEARCH_CONFIGURATION_RESULT as data } from './globalSearchConfigurationResult.js';

/**
 * Фикстура кейса AA-901010-001: до теста (Preconditions) вход техником A, своя Custom ECM конфигурация
 * и страница "Customers"; после теста (Cleanup) поле поиска очищается и закрывается крестиком,
 * своя конфигурация удаляется.
 */
export const test = defineTest.extend<{
  globalSearchConfigurationResultPage: GlobalSearchConfigurationResultPage;
}>({
  /**
   * Готовит конфигурацию и страницу "Customers" техника A, убирает данные после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора и увеличенный срок для медленного стенда.
   */
  globalSearchConfigurationResultPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const globalSearchConfigurationResultPage = new GlobalSearchConfigurationResultPage(
      page,
      testInfo.repeatEachIndex,
    );
    try {
      await globalSearchConfigurationResultPage.prepareConfigurationCase();
      await use(globalSearchConfigurationResultPage);
    } finally {
      await globalSearchConfigurationResultPage.cleanUpConfigurationCase();
    }
  },
});
