import { SharedFolderLevelsPage } from '../pages/SharedFolderLevelsPage.w2.js';
import { SharedFolderLevelsRecipientTechnician } from '../pages/SharedFolderLevelsRecipientTechnician.w2.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_FOLDER_LEVELS as data } from './sharedFolderLevels.js';

/**
 * Фикстуры кейса AA-900870-001: техник B, подготовленный в отдельной сессии браузера,
 * и запись техника B на вкладке "SHARED BY ME" техника A с шарой Preconditions ("AAT-REAL pub 3").
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  sharedFolderLevelsRecipient: SharedFolderLevelsRecipientTechnician;
  sharedFolderLevelsPage: SharedFolderLevelsPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedFolderLevelsRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedFolderLevelsRecipientTechnician(await context.newPage());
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
  sharedFolderLevelsPage: async ({ page, sharedFolderLevelsRecipient }, use, testInfo) => {
    const sharedFolderLevelsPage = new SharedFolderLevelsPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await sharedFolderLevelsPage.prepareRecipientShare(sharedFolderLevelsRecipient.email);
      await use(sharedFolderLevelsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedFolderLevelsPage.cleanUpShares(),
      ]);
    }
  },
});
