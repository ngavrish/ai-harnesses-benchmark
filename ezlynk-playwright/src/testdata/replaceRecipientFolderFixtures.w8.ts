import { ReplaceRecipientFolderPage } from '../pages/ReplaceRecipientFolderPage.w8.js';
import { ReplaceRecipientFolderRecipient } from '../pages/ReplaceRecipientFolderRecipient.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { REPLACE_RECIPIENT_FOLDER as data } from './replaceRecipientFolder.w8.js';

/**
 * Фикстуры кейса AA-900516-001: техник B в отдельной сессии браузера и визард замены расшаренного
 * исходного профиля техника A на шаге "Confirm replacement". Cleanup: "Unshare" технику B, удаление
 * своих профилей и папок техника A и своей папки техника B.
 */
export const test = defineTest.extend<{
  replaceRecipientFolderRecipient: ReplaceRecipientFolderRecipient;
  replaceRecipientFolderPage: ReplaceRecipientFolderPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  replaceRecipientFolderRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    try {
      const recipient = new ReplaceRecipientFolderRecipient(await context.newPage());
      await recipient.logIn();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техников A и B, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест с визардом замены на шаге "Confirm replacement".
   * @param testInfo — Данные теста: номер повтора входит в имена сущностей.
   */
  replaceRecipientFolderPage: async ({ page, replaceRecipientFolderRecipient }, use, testInfo) => {
    data.repeat.index = testInfo.repeatEachIndex;
    const ownerPage = new ReplaceRecipientFolderPage(page);
    let failure: unknown;
    try {
      await ownerPage.prepareOwnerProfiles();
      await replaceRecipientFolderRecipient.prepareRecipientFolder(data.sourceName);
      await ownerPage.openReplaceWizardAtConfirm();
      await use(ownerPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => ownerPage.cleanUpOwnerCase(),
        () => replaceRecipientFolderRecipient.deleteRecipientFolders(),
      ]);
    }
  },
});
