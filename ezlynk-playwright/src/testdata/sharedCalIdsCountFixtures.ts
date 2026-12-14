import { SharedCalIdsCountPage } from '../pages/SharedCalIdsCountPage.js';
import { SharedCalIdsCountRecipient } from '../pages/SharedCalIdsCountRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_CAL_IDS_COUNT as data } from './sharedCalIdsCount.js';

/**
 * Фикстуры кейса AA-900855-001: техник B, подготовленный в отдельной сессии браузера,
 * и вкладка "SHARED BY ME" техника A без шар технику B.
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedCalIdsCountRecipient: SharedCalIdsCountRecipient;
  sharedCalIdsCountPage: SharedCalIdsCountPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedCalIdsCountRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedCalIdsCountRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanCase()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса после теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовой вкладкой "SHARED BY ME".
   * @param testInfo — Данные теста: номер повтора.
   */
  sharedCalIdsCountPage: async ({ page, sharedCalIdsCountRecipient }, use, testInfo) => {
    const sharedCalIdsCountPage = new SharedCalIdsCountPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await sharedCalIdsCountPage.prepareSharedByMe(sharedCalIdsCountRecipient.email);
      await use(sharedCalIdsCountPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedCalIdsCountPage.cleanUpShares(),
      ]);
    }
  },
});
