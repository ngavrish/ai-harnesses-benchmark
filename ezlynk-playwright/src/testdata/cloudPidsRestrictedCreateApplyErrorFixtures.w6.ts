import { CloudPidsRestrictedCreateApplyErrorPage } from '../pages/CloudPidsRestrictedCreateApplyErrorPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common } from './cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_APPLY_ERROR as data } from './cloudPidsRestrictedCreateApplyError.w6.js';

/**
 * Фикстуры кейса AA-901285-001.
 * Preconditions: вход администратором, обработка конфигураций на стенде не идёт, вкладка "RESTRICTED".
 * Cleanup: если конфигурация кейса появилась в списке — удалить её; скрыть уведомление о её ошибке.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedCreateApplyErrorPage: CloudPidsRestrictedCreateApplyErrorPage;
}>({
  /**
   * Готовит страницу, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedCreateApplyErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedCreateApplyErrorPage(page, common.baseUrl);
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
