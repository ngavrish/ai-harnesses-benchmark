import { SharedProfileTiersPage } from '../pages/SharedProfileTiersPage.js';
import { SharedProfileTiersRecipientTechnician } from '../pages/SharedProfileTiersRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_PROFILE_TIERS as data } from './sharedProfileTiers.js';

/**
 * Фикстуры кейса AA-900864-001: техник B, подготовленный в отдельной сессии браузера,
 * и запись техника B на вкладке "SHARED BY ME" техника A с шарой Preconditions
 * ("AAT-REAL ECMTCM 1" — "Full access", "AAT-REAL ECMTCM public" — "Basic access").
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedProfileTiersRecipient: SharedProfileTiersRecipientTechnician;
  sharedProfileTiersPage: SharedProfileTiersPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedProfileTiersRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedProfileTiersRecipientTechnician(await context.newPage());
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
   * @param use — Выполняет тест со стартовой записью техника B на вкладке "SHARED BY ME".
   * @param testInfo — Данные теста: номер повтора.
   */
  sharedProfileTiersPage: async ({ page, sharedProfileTiersRecipient }, use, testInfo) => {
    const sharedProfileTiersPage = new SharedProfileTiersPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await sharedProfileTiersPage.prepareRecipientShare(sharedProfileTiersRecipient.email);
      await use(sharedProfileTiersPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedProfileTiersPage.cleanUpShares(),
      ]);
    }
  },
});
