import { RateShareDeletePage } from '../pages/RateShareDeletePage.js';
import { RateShareDeleteRecipient } from '../pages/RateShareDeleteRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RATE_SHARE_DELETE_REVOKE as data } from './rateShareDeleteRevoke.js';

/**
 * Фикстуры кейса AA-900881-001: техник B в отдельной сессии браузера и экран шары Cal ID
 * F_SUPERDUTY_1112_67LCA техника B у техника A.
 * Cleanup: шара "Unrated" пересоздаётся визардом "NEW SHARE" с "Add uses:" 0, затем техник B
 * удаляет копии этого прогона.
 */
export const test = defineTest.extend<{
  rateShareDeleteRecipient: RateShareDeleteRecipient;
  rateShareDeletePage: RateShareDeletePage;
}>({
  /**
   * Готовит техника B: вход {{TECH_B_EMAIL}} и портал техника. Cleanup выполняется после Cleanup
   * техника A, то есть уже с восстановленной шарой.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  rateShareDeleteRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new RateShareDeleteRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanUpCopies()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и B и восстанавливает шару "Unrated" после теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовым экраном шары Cal ID.
   * @param testInfo — Данные теста: номер повтора.
   */
  rateShareDeletePage: async ({ page, rateShareDeleteRecipient }, use, testInfo) => {
    const ratePage = new RateShareDeletePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await ratePage.prepareRateShareDeleteCase(rateShareDeleteRecipient);
      await use(ratePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => ratePage.restoreRateShare(),
      ]);
    }
  },
});
