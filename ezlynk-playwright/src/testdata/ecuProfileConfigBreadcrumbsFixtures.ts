import { EcuProfileConfigBreadcrumbsPage } from '../pages/EcuProfileConfigBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CONFIG_BREADCRUMBS } from './ecuProfileConfigBreadcrumbs.js';

/**
 * Фикстура кейса AA-900348-001: вход техником A, draft-копия "AA-900348 draft" из ECU Editor и
 * вкладка "BINARIES & CONFIGURATIONS" public-профиля до теста; удаление копии этого прогона через
 * 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{
  configBreadcrumbsPage: EcuProfileConfigBreadcrumbsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: открытие ECU Editor и удаление копии бывают дольше минуты.
   */
  configBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CONFIG_BREADCRUMBS.testTimeoutMs);
    const configBreadcrumbsPage = new EcuProfileConfigBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await configBreadcrumbsPage.prepareConfigBreadcrumbsCase();
      await use(configBreadcrumbsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configBreadcrumbsPage.deleteRunDrafts(),
      ]);
    }
  },
});
