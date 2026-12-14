import { DeleteSourceRecipient } from '../pages/DeleteSourceRecipient.w7.js';
import { EcuProfileDeleteSourcePage } from '../pages/EcuProfileDeleteSourcePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DELETE_SOURCE as data } from './ecuProfileDeleteSource.w7.js';

/**
 * Фикстуры кейса AA-900543-001: техник B в отдельной сессии браузера и стартовая страница техника A —
 * корень Cal ID с исходным профилем, его копией и шарой технику B; у техника B — копия расшаренного
 * профиля. Cleanup: копия техника A и, если тест упал раньше, источник и копия техника B — по id через UI.
 */
export const test = defineTest.extend<{
  deleteSourceRecipient: DeleteSourceRecipient;
  deleteSourcePage: EcuProfileDeleteSourcePage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера; после теста удаляет его копию, если она осталась.
   * @param fixtures Браузер теста.
   * @param use Выполняет тест с авторизованным техником B.
   * @param testInfo Данные теста: таймаут и номер повтора.
   */
  deleteSourceRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const context = await browser.newContext();
    const recipient = new DeleteSourceRecipient(await context.newPage());
    let failure: unknown;
    try {
      await recipient.logIn();
      await use(recipient);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => recipient.deleteLeftoverCopy(),
        () => context.close(),
      ]);
    }
  },
  /**
   * Выполняет Preconditions техника A и техника B, после теста — Cleanup техника A.
   * @param fixtures Браузерная страница теста и авторизованный техник B.
   * @param use Выполняет тест со стартовой страницей техника A.
   */
  deleteSourcePage: async ({ page, deleteSourceRecipient }, use) => {
    const deleteSourcePage = new EcuProfileDeleteSourcePage(page);
    let failure: unknown;
    try {
      await deleteSourcePage.prepareSource();
      await deleteSourceRecipient.resolveSharedSource();
      await deleteSourceRecipient.createRecipientCopy();
      await deleteSourcePage.openStartPage();
      await use(deleteSourcePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => deleteSourcePage.deleteOwnProfiles(),
      ]);
    }
  },
});
