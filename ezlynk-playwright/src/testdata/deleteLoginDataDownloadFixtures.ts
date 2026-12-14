import { DeleteLoginDataDownloadPage } from '../pages/DeleteLoginDataDownloadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DELETE_LOGIN_DATA_DOWNLOAD as data } from './deleteLoginDataDownload.js';

/**
 * Фикстура кейса AA-900046-001: вход техником A и страница "Login Information" до теста;
 * Cleanup после теста — закрыть окно "Download your data and delete login" без удаления логина
 * и удалить скачанные архивы.
 */
export const test = defineTest.extend<{ deleteLoginDataDownloadPage: DeleteLoginDataDownloadPage }>(
  {
    /**
     * Готовит страницу "Login Information", после теста выполняет Cleanup и пробрасывает ошибки.
     * @param fixtures — Браузерная страница теста.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
     */
    deleteLoginDataDownloadPage: async ({ page }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const deleteLoginDataDownloadPage = new DeleteLoginDataDownloadPage(page);
      let prepareError: unknown;
      try {
        await deleteLoginDataDownloadPage.prepareCase();
        await use(deleteLoginDataDownloadPage);
      } catch (error) {
        prepareError = error;
      } finally {
        await cleanUpAll([
          async () => {
            if (prepareError) throw prepareError;
          },
          () => deleteLoginDataDownloadPage.closeDataModal(),
          () => deleteLoginDataDownloadPage.clearDownloadedFiles(),
        ]);
      }
    },
  },
);
