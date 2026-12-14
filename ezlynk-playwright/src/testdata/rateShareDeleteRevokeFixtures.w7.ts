import { RateShareDeletePage } from '../pages/RateShareDeletePage.w7.js';
import { RateShareDeleteRecipient } from '../pages/RateShareDeleteRecipient.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { RATE_SHARE_DELETE_REVOKE as data } from './rateShareDeleteRevoke.w7.js';

/**
 * Фикстуры кейса AA-900881-001: техник B в отдельной сессии браузера и экран шары Cal ID
 * F_SUPERDUTY_1112_67LCA техника B у техника A.
 * Cleanup: шара "Unrated" пересоздаётся визардом "NEW SHARE" с "Add uses:" 0, затем техник B
 * удаляет по id копии, созданные этим прогоном.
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
   */
  rateShareDeletePage: async ({ page, rateShareDeleteRecipient }, use) => {
    const ratePage = new RateShareDeletePage(page);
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
