import { EcuProfileSharingCounterPage } from '../pages/EcuProfileSharingCounterPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SHARING_COUNTER } from './ecuProfileSharingCounter.js';

/**
 * Фикстура кейса AA-900355-001: вход техником A, копия "AAT-REAL ECMTCM 1" с меткой прогона,
 * опубликованная и расшаренная технику B, и вкладка INFO чужого профиля "AAT-REAL B rated" до теста;
 * удаление копии после теста.
 */
export const test = defineTest.extend<{
  sharingCounterPage: EcuProfileSharingCounterPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование, публикация и шара на стенде бывают дольше минуты.
   */
  sharingCounterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SHARING_COUNTER.testTimeoutMs);
    const sharingCounterPage = new EcuProfileSharingCounterPage(page);
    let prepareError: unknown;
    try {
      await sharingCounterPage.prepareSharingCounterCase();
      await use(sharingCounterPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sharingCounterPage.deleteSharingCounterCopies(),
      ]);
    }
  },
});
