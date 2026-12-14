import { EcuProfileReplaceSharedPage } from '../pages/EcuProfileReplaceSharedPage.js';
import { ReplaceSharedRecipient } from '../pages/ReplaceSharedRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_SHARED as data } from './ecuProfileReplaceShared.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900515-001: техник B, авторизованный в отдельной сессии браузера, и визард замены
 * расшаренного технику B исходного профиля техника A на шаге "4. Add release notes".
 * Cleanup: "Unshare" технику B, удаление исходного профиля, профиля замены и папки кейса.
 */
export const test = defineTest.extend<{
  replaceSharedRecipient: ReplaceSharedRecipient;
  replaceSharedPage: EcuProfileReplaceSharedPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  replaceSharedRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    try {
      const recipient = new ReplaceSharedRecipient(await context.newPage());
      await recipient.logIn();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и техника B, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест с визардом замены на шаге "4. Add release notes".
   * @param testInfo — Данные теста: номер повтора входит в имена профилей и папки.
   */
  replaceSharedPage: async ({ page, replaceSharedRecipient }, use, testInfo) => {
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const replaceSharedPage = new EcuProfileReplaceSharedPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await replaceSharedPage.prepareSharedSource();
      await replaceSharedRecipient.waitForSharedProfile(data.sourceName);
      await replaceSharedPage.openReplaceWizardAtNotes();
      await use(replaceSharedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => replaceSharedPage.cleanUpReplaceSharedCase(),
      ]);
    }
  },
});
