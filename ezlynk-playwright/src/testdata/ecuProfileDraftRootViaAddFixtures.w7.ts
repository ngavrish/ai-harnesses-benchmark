import { EcuProfileDraftRootViaAddPage } from '../pages/EcuProfileDraftRootViaAddPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DRAFT_ROOT_VIA_ADD } from './ecuProfileDraftRootViaAdd.w7.js';

/**
 * Фикстура кейса AA-900440-001: вход техником A, скачанный ECM-файл и открытая таблица PUBLIC Cal ID
 * до теста; удаление созданного профиля и скачанного файла после теста.
 */
export const test = defineTest.extend<{
  draftRootViaAddPage: EcuProfileDraftRootViaAddPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление на стенде бывают дольше минуты.
   */
  draftRootViaAddPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DRAFT_ROOT_VIA_ADD.testTimeoutMs);
    const draftRootViaAddPage = new EcuProfileDraftRootViaAddPage(page);
    let prepareError: unknown;
    try {
      await draftRootViaAddPage.prepareDraftRootViaAddCase();
      await use(draftRootViaAddPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftRootViaAddPage.cleanUpDraftRootViaAddCase(),
      ]);
    }
  },
});
