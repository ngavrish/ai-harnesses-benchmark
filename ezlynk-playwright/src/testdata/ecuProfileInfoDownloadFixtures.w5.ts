import { EcuProfileInfoDownloadPage } from '../pages/EcuProfileInfoDownloadPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_INFO_DOWNLOAD as data } from './ecuProfileInfoDownload.w5.js';

/**
 * Фикстура кейса AA-900690-001: Preconditions до теста (вход техником A, подтверждение скачивания
 * паролем аккаунта, черновая копия профиля, стартовая страница "ECU Profiles") и Cleanup после
 * теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ infoDownloadPage: EcuProfileInfoDownloadPage }>({
  /**
   * Готовит профиль кейса; после теста удаляет скачанные файлы, закрывает редактор и удаляет копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут.
   */
  infoDownloadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const infoDownloadPage = new EcuProfileInfoDownloadPage(page);
    let prepareError: unknown;
    try {
      await infoDownloadPage.prepareCase();
      await use(infoDownloadPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => infoDownloadPage.cleanUpCase(),
      ]);
    }
  },
});
