import { CloudPidsRestrictedEditFileCountErrorPage } from '../pages/CloudPidsRestrictedEditFileCountErrorPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as stand } from './cloudPidsPublicCorruptArchive.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_FILE_COUNT_ERROR as data } from './cloudPidsRestrictedEditFileCountError.w5-1.js';

/**
 * Фикстуры кейса AA-901288-004.
 * Preconditions: вход администратором, собственная тестовая Restricted-конфигурация, открыто окно
 * "1. EDIT RESTRICTED CONFIGURATION" (3dot → "Edit"). Cleanup: визард закрывается кнопкой
 * "Cancel" без сохранения, собственная тестовая конфигурация удаляется.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedEditFileCountErrorPage: CloudPidsRestrictedEditFileCountErrorPage;
}>({
  /**
   * Выполняет Preconditions, передаёт страницу тесту и выполняет Cleanup.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedEditFileCountErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const editPage = new CloudPidsRestrictedEditFileCountErrorPage(page, stand.baseUrl);
    let failure: unknown;
    try {
      await editPage.prepareEditCase();
      await use(editPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => editPage.cleanEditCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
