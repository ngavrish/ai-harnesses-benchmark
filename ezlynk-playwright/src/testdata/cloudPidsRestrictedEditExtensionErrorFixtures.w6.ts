import { CloudPidsRestrictedEditExtensionErrorPage } from '../pages/CloudPidsRestrictedEditExtensionErrorPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common } from './cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_EXTENSION_ERROR as data } from './cloudPidsRestrictedEditExtensionError.w6.js';

/**
 * Фикстура кейса AA-901288-002: вход администратором, собственная тестовая Restricted-конфигурация
 * и открытое окно "1. EDIT RESTRICTED CONFIGURATION".
 * Cleanup закрывает визард кнопкой "Cancel" без сохранения и удаляет конфигурацию этого прогона
 * по id через UI.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedEditExtensionErrorPage: CloudPidsRestrictedEditExtensionErrorPage;
}>({
  /**
   * Готовит открытый визард, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedEditExtensionErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsRestrictedEditExtensionErrorPage(page, common.baseUrl);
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
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
