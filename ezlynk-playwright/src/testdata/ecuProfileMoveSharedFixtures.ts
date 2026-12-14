import { EcuProfileMoveSharedPage } from '../pages/EcuProfileMoveSharedPage.js';
import { ReplaceSharedRecipient } from '../pages/ReplaceSharedRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MOVE_SHARED as data } from './ecuProfileMoveShared.js';

/**
 * Фикстуры кейса AA-900494-001: техник B, авторизованный в отдельной сессии браузера, и стартовая
 * страница техника A — корень Cal ID с собственным профилем, расшаренным технику B, и собственной
 * Public-подпапкой. Cleanup: профиль обратно в корень, удаление профиля и подпапки прогона.
 */
export const test = defineTest.extend<{
  moveSharedRecipient: ReplaceSharedRecipient;
  moveSharedPage: EcuProfileMoveSharedPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  moveSharedRecipient: async ({ browser }, use, testInfo) => {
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
   * @param use — Выполняет тест со стартовой страницей техника A.
   * @param testInfo — Данные теста: номер повтора.
   */
  moveSharedPage: async ({ page, moveSharedRecipient }, use, testInfo) => {
    const moveSharedPage = new EcuProfileMoveSharedPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await moveSharedPage.prepareSharedProfile();
      await moveSharedRecipient.waitForSharedProfile(data.profileName);
      await moveSharedPage.openStartPage();
      await use(moveSharedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => moveSharedPage.restoreAndDeleteOwnData(),
      ]);
    }
  },
});
