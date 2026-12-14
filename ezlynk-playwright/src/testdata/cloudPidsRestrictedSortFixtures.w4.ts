import { CloudPidsRestrictedSortPage } from '../pages/CloudPidsRestrictedSortPage.w4.js';
import { test as defineTest } from '../uiFixtures.w4.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_SORT as data } from './cloudPidsRestrictedSort.w4.js';

/**
 * Фикстуры кейса AA-901300-001.
 * Preconditions: вход администратором, три конфигурации кейса, вкладка "RESTRICTED".
 * Cleanup: данные не изменяются; сбрасывается состояние страницы.
 */
export const test = defineTest.extend<{ cloudPidsRestrictedSortPage: CloudPidsRestrictedSortPage }>(
  {
    /**
     * Готовит вкладку RESTRICTED, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
     * @param fixtures — Браузерная страница теста.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param info — Метаданные теста для таймаута.
     */
    cloudPidsRestrictedSortPage: async ({ page }, use, info) => {
      info.setTimeout(data.testTimeoutMs);
      const sortPage = new CloudPidsRestrictedSortPage(page);
      let failure: unknown;
      try {
        await sortPage.prepareCase();
        await use(sortPage);
      } catch (error) {
        failure = error;
      } finally {
        await cleanUpAll([
          () => sortPage.cleanCase(),
          async () => {
            if (failure) throw failure;
          },
        ]);
      }
    },
  },
);
