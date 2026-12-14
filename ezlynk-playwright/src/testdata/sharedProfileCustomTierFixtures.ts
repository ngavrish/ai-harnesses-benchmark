import { SharedProfileCustomTierPage } from '../pages/SharedProfileCustomTierPage.js';
import { SharedProfileCustomTierRecipientTechnician } from '../pages/SharedProfileCustomTierRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_PROFILE_CUSTOM_TIER as data } from './sharedProfileCustomTier.js';

/**
 * Фикстуры кейса AA-900867-001: техник B, подготовленный в отдельной сессии браузера,
 * и запись техника B на вкладке "SHARED BY ME" техника A с шарой Preconditions
 * ("AAT-REAL ECMTCM 1" и "AAT-REAL ECMTCM public"; "AAT-REAL pub 5" не расшарен и имеет
 * кастомный тир "AA-900867 custom").
 * Cleanup: тир "Full access" у "AAT-REAL pub 5" и "Done" окна "My shared ECU profiles",
 * затем "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedProfileCustomTierRecipient: SharedProfileCustomTierRecipientTechnician;
  sharedProfileCustomTierPage: SharedProfileCustomTierPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedProfileCustomTierRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedProfileCustomTierRecipientTechnician(await context.newPage());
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
  sharedProfileCustomTierPage: async (
    { page, sharedProfileCustomTierRecipient },
    use,
    testInfo,
  ) => {
    const sharedProfileCustomTierPage = new SharedProfileCustomTierPage(
      page,
      testInfo.repeatEachIndex,
    );
    let failure: unknown;
    try {
      await sharedProfileCustomTierPage.prepareRecipientShare(
        sharedProfileCustomTierRecipient.email,
      );
      await use(sharedProfileCustomTierPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedProfileCustomTierPage.closeWithDone(),
        () => sharedProfileCustomTierPage.cleanUpShares(),
      ]);
    }
  },
});
