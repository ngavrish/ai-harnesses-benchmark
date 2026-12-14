import { SharedProfileTierChoicePage } from '../pages/SharedProfileTierChoicePage.js';
import { SharedProfileTierChoiceRecipientTechnician } from '../pages/SharedProfileTierChoiceRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_PROFILE_TIER_CHOICE as data } from './sharedProfileTierChoice.js';

/**
 * Фикстуры кейса AA-900866-001: техник B, подготовленный в отдельной сессии браузера,
 * и запись техника B на вкладке "SHARED BY ME" техника A с шарой Preconditions
 * (в ней "AAT-REAL ECMTCM 1" с кастомными тирами).
 * Cleanup: "Done" окна "My shared ECU profiles" без смены тира, затем "Delete shares"
 * в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedProfileTierChoiceRecipient: SharedProfileTierChoiceRecipientTechnician;
  sharedProfileTierChoicePage: SharedProfileTierChoicePage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedProfileTierChoiceRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedProfileTierChoiceRecipientTechnician(await context.newPage());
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
  sharedProfileTierChoicePage: async (
    { page, sharedProfileTierChoiceRecipient },
    use,
    testInfo,
  ) => {
    const sharedProfileTierChoicePage = new SharedProfileTierChoicePage(
      page,
      testInfo.repeatEachIndex,
    );
    let failure: unknown;
    try {
      await sharedProfileTierChoicePage.prepareRecipientShare(
        sharedProfileTierChoiceRecipient.email,
      );
      await use(sharedProfileTierChoicePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedProfileTierChoicePage.closeWithDone(),
        () => sharedProfileTierChoicePage.cleanUpShares(),
      ]);
    }
  },
});
