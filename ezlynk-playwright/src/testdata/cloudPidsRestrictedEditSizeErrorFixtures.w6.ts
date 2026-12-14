import { CloudPidsRestrictedEditSizeErrorPage } from '../pages/CloudPidsRestrictedEditSizeErrorPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common } from './cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_SIZE_ERROR as data } from './cloudPidsRestrictedEditSizeError.w6.js';

/**
 * Фикстура кейса AA-901288-003: тестовый архив 301 MB, вход администратором, собственная тестовая
 * Restricted-конфигурация и открытое окно "1. EDIT RESTRICTED CONFIGURATION".
 * Cleanup закрывает визард кнопкой "Cancel" без сохранения, удаляет конфигурацию этого прогона
 * по id через UI и локальный архив.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedEditSizeErrorPage: CloudPidsRestrictedEditSizeErrorPage;
}>({
  /**
   * Готовит открытый визард, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedEditSizeErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsRestrictedEditSizeErrorPage(page, common.baseUrl);
    let failure: unknown;
    try {
      await casePage.prepareCase();
      await use(casePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => casePage.closeWizard(),
        () => casePage.deleteOwnConfigurationById(),
        () => casePage.removeTestArchive(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
