import { AppsVersionDeletePage } from '../pages/AppsVersionDeletePage.w4.js';
import { test as defineTest } from '../uiFixtures.w4.js';
import { APPS_VERSION_DELETE } from './appsVersionDelete.w4.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901319-001: вход администратором, вкладка "APPS", версия-компаньон и тестовая
 * версия "Test app" через "Add version" до теста; удаление своих версий через UI после теста.
 */
export const test = defineTest.extend<{ appsVersionDeletePage: AppsVersionDeletePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: два прохода мастера требуют увеличенного тайм-аута.
   */
  appsVersionDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(APPS_VERSION_DELETE.testTimeoutMs);
    const appsVersionDeletePage = new AppsVersionDeletePage(page);
    let prepareError: unknown;
    try {
      await appsVersionDeletePage.prepareCase();
      await use(appsVersionDeletePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => appsVersionDeletePage.cleanCase(),
      ]);
    }
  },
});
