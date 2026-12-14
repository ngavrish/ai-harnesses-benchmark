import { CloudPidsRestrictedEditFileCountErrorPage } from '../pages/CloudPidsRestrictedEditFileCountErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_FILE_COUNT_ERROR as data } from './cloudPidsRestrictedEditFileCountError.js';

/**
 * Фикстура кейса AA-901288-004: тестовый архив с 1 300 001 файлом, вход администратором,
 * собственная тестовая Restricted-конфигурация и открытое окно "1. EDIT RESTRICTED CONFIGURATION".
 * Cleanup закрывает визард кнопкой "Cancel" без сохранения, удаляет тестовую конфигурацию и архив.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedEditFileCountErrorPage: CloudPidsRestrictedEditFileCountErrorPage;
}>({
  /**
   * Готовит открытый визард, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedEditFileCountErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsRestrictedEditFileCountErrorPage(page);
    let failure: unknown;
    try {
      await casePage.prepareCase();
      await use(casePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => casePage.closeWizard(),
        () => casePage.deleteTestConfiguration(),
        () => casePage.removeTestArchive(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
