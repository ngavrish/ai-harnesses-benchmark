import { EcuProfileDraftCalIdTablePage } from '../pages/EcuProfileDraftCalIdTablePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DRAFT_CAL_ID_TABLE } from './ecuProfileDraftCalIdTable.w6.js';

/**
 * Фикстура кейса AA-900438-001: вход техником A, скачанный ECM-файл и открытая таблица DRAFT Cal ID
 * до теста; удаление созданного профиля и скачанного файла после теста.
 */
export const test = defineTest.extend<{ draftCalIdTablePage: EcuProfileDraftCalIdTablePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление на стенде бывают дольше минуты.
   */
  draftCalIdTablePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DRAFT_CAL_ID_TABLE.testTimeoutMs);
    const draftCalIdTablePage = new EcuProfileDraftCalIdTablePage(page);
    let prepareError: unknown;
    try {
      await draftCalIdTablePage.prepareDraftCalIdTableCase();
      await use(draftCalIdTablePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftCalIdTablePage.cleanUpDraftCalIdTableCase(),
      ]);
    }
  },
});
