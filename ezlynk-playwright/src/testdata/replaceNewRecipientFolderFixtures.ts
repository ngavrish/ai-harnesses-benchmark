import { ReplaceNewRecipientFolderPage } from '../pages/ReplaceNewRecipientFolderPage.js';
import { ReplaceNewRecipientFolderRecipient } from '../pages/ReplaceNewRecipientFolderRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REPLACE_NEW_RECIPIENT_FOLDER as data } from './replaceNewRecipientFolder.js';

/**
 * Фикстуры кейса AA-900533-001: техник B в отдельной сессии браузера и визард замены расшаренного
 * исходного профиля техника A на шаге "Confirm replacement". Cleanup: "Unshare" технику B, удаление
 * профилей "AA-900533 new"/"AA-900533 source" и папки "AA-900533 owner" у A, папки
 * "AA-900533 recipient" у B и скачанного файла F1112C67E.bin.
 */
export const test = defineTest.extend<{
  replaceNewRecipientFolderRecipient: ReplaceNewRecipientFolderRecipient;
  replaceNewRecipientFolderPage: ReplaceNewRecipientFolderPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  replaceNewRecipientFolderRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    try {
      const recipient = new ReplaceNewRecipientFolderRecipient(await context.newPage());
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
  replaceNewRecipientFolderPage: async (
    { page, replaceNewRecipientFolderRecipient },
    use,
    testInfo,
  ) => {
    data.repeat.index = testInfo.repeatEachIndex;
    const ownerPage = new ReplaceNewRecipientFolderPage(page);
    let failure: unknown;
    try {
      await ownerPage.prepareOwnerSource();
      await replaceNewRecipientFolderRecipient.prepareRecipientFolder(data.sourceName);
      await ownerPage.openReplaceNewWizardAtConfirm();
      await use(ownerPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => ownerPage.cleanUpOwnerSource(),
        () => replaceNewRecipientFolderRecipient.deleteRecipientFolders(),
      ]);
    }
  },
});
