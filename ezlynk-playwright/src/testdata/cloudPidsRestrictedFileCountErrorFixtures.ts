import { CloudPidsRestrictedFileCountErrorPage } from '../pages/CloudPidsRestrictedFileCountErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_FILE_COUNT_ERROR as data } from './cloudPidsRestrictedFileCountError.js';

/**
 * Фикстура кейса AA-901278-004: тестовый архив с 1 300 001 файлом, вход администратором,
 * вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" и открытое окно
 * "1. ADD RESTRICTED CONFIGURATION". Cleanup закрывает визард кнопкой "Cancel" без сохранения,
 * удаляет конфигурацию этого прогона, если стенд её всё же создал, и локальный архив.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedFileCountErrorPage: CloudPidsRestrictedFileCountErrorPage;
}>({
  /**
   * Готовит открытый визард, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedFileCountErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedFileCountErrorPage(page);
    let failure: unknown;
    try {
      await restrictedPage.prepareCase();
      await use(restrictedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => restrictedPage.closeWizard(),
        () => restrictedPage.deleteRunConfigurations(),
        () => restrictedPage.removeTestArchive(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
