import { EcuProfileReplaceNewSharedPage } from '../pages/EcuProfileReplaceNewSharedPage.w7.js';
import { ReplaceNewSharedRecipient } from '../pages/ReplaceNewSharedRecipient.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_NEW_SHARED as data } from './ecuProfileReplaceNewShared.w7.js';

/**
 * Фикстуры кейса AA-900532-001: техник B, авторизованный в отдельной сессии браузера, и визард замены
 * расшаренного технику B исходного профиля техника A на шаге "5. Confirm replacement".
 * Cleanup: "Unshare" технику B, удаление исходного и нового профилей и папки кейса этого прогона.
 */
export const test = defineTest.extend<{
  replaceNewSharedRecipient: ReplaceNewSharedRecipient;
  replaceNewSharedPage: EcuProfileReplaceNewSharedPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  replaceNewSharedRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    try {
      const recipient = new ReplaceNewSharedRecipient(await context.newPage());
      await recipient.logIn();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и техника B, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест с визардом замены на шаге "5. Confirm replacement".
   * @param testInfo — Данные теста: номер повтора входит в имена профиля и папки.
   */
  replaceNewSharedPage: async ({ page, replaceNewSharedRecipient }, use, testInfo) => {
    data.repeat.index = testInfo.repeatEachIndex;
    const replaceNewSharedPage = new EcuProfileReplaceNewSharedPage(page);
    let failure: unknown;
    try {
      await replaceNewSharedPage.prepareNewReplaceCase();
      await replaceNewSharedRecipient.waitForSharedProfile(data.sourceName);
      await replaceNewSharedPage.openNewReplaceConfirmStep();
      await use(replaceNewSharedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => replaceNewSharedPage.cleanUpNewReplaceCase(),
      ]);
    }
  },
});
