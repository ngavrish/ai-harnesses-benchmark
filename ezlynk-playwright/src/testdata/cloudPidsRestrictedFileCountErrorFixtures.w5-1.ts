import { CloudPidsRestrictedFileCountErrorPage } from '../pages/CloudPidsRestrictedFileCountErrorPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as stand } from './cloudPidsPublicCorruptArchive.js';
import { CLOUD_PIDS_RESTRICTED_FILE_COUNT_ERROR as data } from './cloudPidsRestrictedFileCountError.w5-1.js';

/**
 * Фикстуры кейса AA-901278-004.
 * Preconditions: вход администратором, вкладка "RESTRICTED", открыто окно
 * "1. ADD RESTRICTED CONFIGURATION". Cleanup: визард закрывается кнопкой "Cancel" без сохранения.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedFileCountErrorPage: CloudPidsRestrictedFileCountErrorPage;
}>({
  /**
   * Выполняет Preconditions, передаёт страницу тесту и выполняет Cleanup.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedFileCountErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedFileCountErrorPage(page, stand.baseUrl);
    let failure: unknown;
    try {
      await restrictedPage.openStartPage();
      await use(restrictedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => restrictedPage.closeWizard(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
