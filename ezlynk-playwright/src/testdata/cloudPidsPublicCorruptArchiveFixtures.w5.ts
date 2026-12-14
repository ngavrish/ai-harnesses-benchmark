import { CloudPidsPublicCorruptArchivePage } from '../pages/CloudPidsPublicCorruptArchivePage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE as data } from './cloudPidsPublicCorruptArchive.js';

/**
 * Фикстуры кейса AA-901274-001.
 * Preconditions: вход администратором, вкладка "PUBLIC", исходная публичная конфигурация зафиксирована.
 * Cleanup: данные не изменяются, очистка не требуется (кнопка "Submit" не нажимается).
 */
export const test = defineTest.extend<{
  cloudPidsPublicCorruptArchivePage: CloudPidsPublicCorruptArchivePage;
}>({
  /**
   * Выполняет Preconditions и передаёт подготовленную страницу тесту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsPublicCorruptArchivePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const publicPage = new CloudPidsPublicCorruptArchivePage(page, data.baseUrl);
    await publicPage.prepareCase();
    await use(publicPage);
  },
});
