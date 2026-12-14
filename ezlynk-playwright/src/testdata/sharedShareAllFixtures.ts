import { SharedShareAllPage } from '../pages/SharedShareAllPage.js';
import { SharedShareAllRecipientTechnician } from '../pages/SharedShareAllRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_SHARE_ALL as data } from './sharedShareAll.js';

/**
 * Фикстуры кейса AA-900871-001: техник B, подготовленный в отдельной сессии браузера,
 * и окно "MY SHARED ECU PROFILES" техника A для записи Cal ID техника B с шарой Preconditions
 * ("AAT-REAL ECM only"). Cleanup: "Delete shares" в записи техника B и "Delete" в окне
 * "DELETE SHARES" (без записи Cal ID после "Unshare all" — пропускается).
 */
export const test = defineTest.extend<{
  sharedShareAllRecipient: SharedShareAllRecipientTechnician;
  sharedShareAllPage: SharedShareAllPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedShareAllRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedShareAllRecipientTechnician(await context.newPage());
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
   * @param use — Выполняет тест со стартовым окном "MY SHARED ECU PROFILES".
   * @param testInfo — Данные теста: номер повтора.
   */
  sharedShareAllPage: async ({ page, sharedShareAllRecipient }, use, testInfo) => {
    const sharedShareAllPage = new SharedShareAllPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await sharedShareAllPage.prepareRecipientShare(sharedShareAllRecipient.email);
      await use(sharedShareAllPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedShareAllPage.cleanUpShares(),
      ]);
    }
  },
});
