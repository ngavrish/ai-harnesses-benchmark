import { EcuProfilePublicFromDraftSubfolderPage } from '../pages/EcuProfilePublicFromDraftSubfolderPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLIC_FROM_DRAFT_SUBFOLDER } from './ecuProfilePublicFromDraftSubfolder.w8.js';

/**
 * Фикстура кейса AA-900437-001: вход техником A, скачанный ECM-файл и открытая DRAFT подпапка кейса
 * до теста; удаление созданного профиля, подпапки и скачанного файла после теста.
 */
export const test = defineTest.extend<{
  draftSubfolderPage: EcuProfilePublicFromDraftSubfolderPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление на стенде бывают дольше минуты.
   */
  draftSubfolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLIC_FROM_DRAFT_SUBFOLDER.testTimeoutMs);
    const draftSubfolderPage = new EcuProfilePublicFromDraftSubfolderPage(page);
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
