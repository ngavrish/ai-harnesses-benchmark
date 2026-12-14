import { SharedProfileDefaultTierPage } from '../pages/SharedProfileDefaultTierPage.js';
import { SharedProfileDefaultTierRecipientTechnician } from '../pages/SharedProfileDefaultTierRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_PROFILE_DEFAULT_TIER as data } from './sharedProfileDefaultTier.js';

/**
 * Фикстуры кейса AA-900865-001: техник B, подготовленный в отдельной сессии браузера,
 * и запись техника B на вкладке "SHARED BY ME" техника A с шарой Preconditions
 * ("AAT-REAL ECMTCM 1" и "AAT-REAL ECMTCM public"; "AAT-REAL pub 5" не расшарен).
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedProfileDefaultTierRecipient: SharedProfileDefaultTierRecipientTechnician;
  sharedProfileDefaultTierPage: SharedProfileDefaultTierPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedProfileDefaultTierRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedProfileDefaultTierRecipientTechnician(await context.newPage());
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
  sharedProfileDefaultTierPage: async (
    { page, sharedProfileDefaultTierRecipient },
    use,
    testInfo,
  ) => {
    const sharedProfileDefaultTierPage = new SharedProfileDefaultTierPage(
      page,
      testInfo.repeatEachIndex,
    );
    let failure: unknown;
    try {
      await sharedProfileDefaultTierPage.prepareRecipientShare(
        sharedProfileDefaultTierRecipient.email,
      );
      await use(sharedProfileDefaultTierPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedProfileDefaultTierPage.cleanUpShares(),
      ]);
    }
  },
});
