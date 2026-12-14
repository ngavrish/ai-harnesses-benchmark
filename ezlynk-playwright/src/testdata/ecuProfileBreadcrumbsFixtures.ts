import { EcuProfileBreadcrumbsPage } from '../pages/EcuProfileBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_BREADCRUMBS as data } from './ecuProfileBreadcrumbs.js';

/**
 * Фикстура кейса AA-900328-001: Preconditions до теста (вход техником A, вкладка INFO профиля
 * "AAT-REAL ECMTCM public"). Данные кейса не изменяются, поэтому Cleanup не нужен.
 */
export const test = defineTest.extend<{ profileBreadcrumbsPage: EcuProfileBreadcrumbsPage }>({
  /**
   * Готовит стартовую страницу кейса, передаёт её тесту и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут.
   */
  profileBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const profileBreadcrumbsPage = new EcuProfileBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await profileBreadcrumbsPage.prepareBreadcrumbsCase();
      await use(profileBreadcrumbsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
