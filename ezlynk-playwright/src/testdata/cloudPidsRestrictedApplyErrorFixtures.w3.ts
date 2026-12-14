import { CloudPidsRestrictedApplyErrorPage } from '../pages/CloudPidsRestrictedApplyErrorPage.w3.js';
import { test as defineTest } from '../uiFixtures.w3.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as data } from './cloudPidsRestrictedApplyError.w3.js';

/**
 * Фикстуры кейса AA-901296-001.
 * Preconditions: вход администратором, тестовая Restricted-конфигурация с применённым исходным
 * архивом, вкладка "RESTRICTED".
 * Cleanup: скрыть уведомление об ошибке применения тестовой конфигурации и удалить её.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedApplyErrorPage: CloudPidsRestrictedApplyErrorPage;
}>({
  /**
   * Готовит тестовую конфигурацию, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedApplyErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedApplyErrorPage(page, data.baseUrl);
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
