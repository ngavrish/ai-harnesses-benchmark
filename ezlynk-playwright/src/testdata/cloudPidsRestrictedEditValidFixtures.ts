import { CloudPidsRestrictedEditValidPage } from '../pages/CloudPidsRestrictedEditValidPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_VALID as data } from './cloudPidsRestrictedEditValid.js';

/**
 * Фикстуры кейса AA-901288-001.
 * Preconditions: вход администратором, тестовая Restricted-конфигурация с зафиксированными
 * значениями и "Modified at", вкладка "RESTRICTED".
 * Cleanup: вернуть исходный архив и значения через "Edit" и удалить тестовую конфигурацию.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedEditValidPage: CloudPidsRestrictedEditValidPage;
}>({
  /**
   * Готовит тестовую конфигурацию, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedEditValidPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedEditValidPage(page, data.baseUrl);
    let failure: unknown;
    try {
      await restrictedPage.prepareCase();
      await use(restrictedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => restrictedPage.cleanCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
