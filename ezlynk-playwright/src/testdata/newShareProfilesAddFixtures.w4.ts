import { NewShareProfilesAddPage } from '../pages/NewShareProfilesAddPage.w4.js';
import { NewShareProfilesAddRecipientTechnician } from '../pages/NewShareProfilesAddRecipientTechnician.w4.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_SHARE_PROFILES_ADD as data } from './newShareProfilesAdd.js';

/**
 * Фикстуры кейса AA-900863-001: техник B, подготовленный в отдельной сессии браузера,
 * и вкладка "SHARED BY ME" техника A с шарой Preconditions технику B (4 профиля).
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  newShareProfilesAddRecipient: NewShareProfilesAddRecipientTechnician;
  newShareProfilesAddPage: NewShareProfilesAddPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  newShareProfilesAddRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new NewShareProfilesAddRecipientTechnician(await context.newPage());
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
  newShareProfilesAddPage: async ({ page, newShareProfilesAddRecipient }, use, testInfo) => {
    const newShareProfilesAddPage = new NewShareProfilesAddPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await newShareProfilesAddPage.prepareRecipientShare(newShareProfilesAddRecipient.email);
      await use(newShareProfilesAddPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => newShareProfilesAddPage.cleanUpShares(),
      ]);
    }
  },
});
