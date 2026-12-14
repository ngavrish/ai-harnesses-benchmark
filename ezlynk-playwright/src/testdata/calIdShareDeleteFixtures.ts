import { CalIdShareDeletePage } from '../pages/CalIdShareDeletePage.js';
import { CalIdShareDeleteRecipient } from '../pages/CalIdShareDeleteRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { CAL_ID_SHARE_DELETE as data } from './calIdShareDelete.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстуры кейса AA-900878-001: техник B в отдельной сессии браузера и список Cal ID шар техника B
 * у техника A после шары R672350BCA и копий техника B.
 * Cleanup: шара R672350BCA восстанавливается визардом "NEW SHARE", у техника B снова "Uses left: 6",
 * оставшиеся копии кейса удаляются.
 */
export const test = defineTest.extend<{
  calIdShareDeleteRecipient: CalIdShareDeleteRecipient;
  calIdShareDeletePage: CalIdShareDeletePage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: вход {{TECH_B_EMAIL}} и портал техника.
   * Cleanup выполняется после Cleanup техника A, то есть уже с восстановленной шарой.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  calIdShareDeleteRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new CalIdShareDeleteRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanUpCopies(), () => recipient.checkUsesRestored()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и B и восстанавливает шару Cal ID после теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовым списком Cal ID техника B.
   * @param testInfo — Данные теста: номер повтора.
   */
  calIdShareDeletePage: async ({ page, calIdShareDeleteRecipient }, use, testInfo) => {
    const calIdPage = new CalIdShareDeletePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await calIdPage.prepareCalIdShareDeleteCase(calIdShareDeleteRecipient);
      await use(calIdPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => calIdPage.restoreCaseShare(),
      ]);
    }
  },
});
