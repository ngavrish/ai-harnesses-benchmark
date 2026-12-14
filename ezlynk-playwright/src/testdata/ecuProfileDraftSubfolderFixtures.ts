import { EcuProfileDraftSubfolderPage } from '../pages/EcuProfileDraftSubfolderPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DRAFT_SUBFOLDER } from './ecuProfileDraftSubfolder.js';

/**
 * Фикстура кейса AA-900439-001: вход техником A, скачивание ECM-файла и подпапка кейса в DRAFT
 * до теста; удаление созданного профиля, подпапки и скачанного файла после теста.
 */
export const test = defineTest.extend<{ draftSubfolderPage: EcuProfileDraftSubfolderPage }>({
  /**
   * Готовит открытую подпапку кейса на вкладке DRAFT и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов на стенде бывает дольше минуты.
   */
  draftSubfolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DRAFT_SUBFOLDER.testTimeoutMs);
    const draftSubfolderPage = new EcuProfileDraftSubfolderPage(page);
    let prepareError: unknown;
    try {
      await draftSubfolderPage.prepareDraftSubfolderCase();
      await use(draftSubfolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftSubfolderPage.cleanUpDraftSubfolderCase(),
      ]);
    }
  },
});
