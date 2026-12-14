import { CloudPidsPublicFileCountErrorPage } from '../pages/CloudPidsPublicFileCountErrorPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as stand } from './cloudPidsPublicCorruptArchive.js';
import { CLOUD_PIDS_PUBLIC_FILE_COUNT_ERROR as data } from './cloudPidsPublicFileCountError.w5.js';

/**
 * Фикстуры кейса AA-901269-001.
 * Preconditions: вход администратором, стартовая страница — вкладка "PUBLIC".
 * Cleanup: данные не изменяются, очистка не требуется (стенд отклоняет архив на предзагрузке,
 * кнопка "Submit" не нажимается).
 */
export const test = defineTest.extend<{
  cloudPidsPublicFileCountErrorPage: CloudPidsPublicFileCountErrorPage;
}>({
  /**
   * Выполняет Preconditions и передаёт подготовленную страницу тесту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsPublicFileCountErrorPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const publicPage = new CloudPidsPublicFileCountErrorPage(page, stand.baseUrl);
    await publicPage.openStartPage();
    await use(publicPage);
  },
});
