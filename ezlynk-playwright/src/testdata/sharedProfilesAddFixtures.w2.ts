import { SharedProfilesAddPage } from '../pages/SharedProfilesAddPage.w2.js';
import { SharedProfilesAddRecipientTechnician } from '../pages/SharedProfilesAddRecipientTechnician.w2.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_PROFILES_ADD as data } from './sharedProfilesAdd.js';

/**
 * Фикстуры кейса AA-900862-001: техник B, подготовленный в отдельной сессии браузера,
 * и вкладка "SHARED BY ME" техника A с шарой Preconditions технику B.
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedProfilesAddRecipient: SharedProfilesAddRecipientTechnician;
  sharedProfilesAddPage: SharedProfilesAddPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedProfilesAddRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedProfilesAddRecipientTechnician(await context.newPage());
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
  sharedProfilesAddPage: async ({ page, sharedProfilesAddRecipient }, use, testInfo) => {
    const sharedProfilesAddPage = new SharedProfilesAddPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await sharedProfilesAddPage.prepareRecipientShare(sharedProfilesAddRecipient.email);
      await use(sharedProfilesAddPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedProfilesAddPage.cleanUpShares(),
      ]);
    }
  },
});
