import { EcuProfileBinaryDownloadPage } from '../pages/EcuProfileBinaryDownloadPage.w2.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900349-001: вход техником A и настройка "Using EZ LYNK account password"
 * до теста; удаление скачанных файлов и возврат настройки после теста.
 */
export const test = defineTest.extend<{ binaryDownloadPage: EcuProfileBinaryDownloadPage }>({
  /**
   * Готовит страницу скачивания бинарного файла и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  binaryDownloadPage: async ({ page }, use) => {
    const binaryDownloadPage = new EcuProfileBinaryDownloadPage(page);
    let prepareError: unknown;
    try {
      await binaryDownloadPage.prepareCase();
      await use(binaryDownloadPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => binaryDownloadPage.deleteDownloadedFiles(),
        () => binaryDownloadPage.restoreAccountPasswordMethod(),
      ]);
    }
  },
});
