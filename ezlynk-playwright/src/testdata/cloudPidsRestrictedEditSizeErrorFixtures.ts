import { CloudPidsRestrictedEditSizeErrorPage } from '../pages/CloudPidsRestrictedEditSizeErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_SIZE_ERROR as data } from './cloudPidsRestrictedEditSizeError.js';

/**
 * Фикстура кейса AA-901288-003: тестовый архив 301 MB, вход администратором, собственная тестовая
 * Restricted-конфигурация и открытое окно "1. EDIT RESTRICTED CONFIGURATION".
 * Cleanup закрывает визард кнопкой "Cancel" без сохранения, удаляет тестовую конфигурацию и архив.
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
    const casePage = new CloudPidsRestrictedEditSizeErrorPage(page);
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
