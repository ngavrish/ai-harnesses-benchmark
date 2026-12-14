import { ProfileUnshareRecipientTechnician } from '../pages/ProfileUnshareRecipientTechnician.js';
import { RateChangeMailPage } from '../pages/RateChangeMailPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RATE_CHANGE_MAIL as data } from './rateChangeMail.js';

/**
 * Фикстуры кейса AA-900096-001: техник B ({{TECH_B_EMAIL}}) в отдельной сессии браузера и техник A
 * в PUBLIC папке Cal ID F_SUPERDUTY_1112_67LCA с профилем "AAT-REAL ECMTCM public" ("Unrated"),
 * расшаренным технику B. Cleanup: "Unrated", шара, телефон и переключатель, письма прогона.
 */
export const test = defineTest.extend<{
  rateChangeMailRecipient: ProfileUnshareRecipientTechnician;
  rateChangeMailPage: RateChangeMailPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: вход {{TECH_B_EMAIL}} и портал техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  rateChangeMailRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    try {
      const recipient = new ProfileUnshareRecipientTechnician(await context.newPage());
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса после теста, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовой PUBLIC папкой Cal ID.
   * @param testInfo — Данные теста: номер повтора.
   */
  rateChangeMailPage: async ({ page, rateChangeMailRecipient }, use, testInfo) => {
    void rateChangeMailRecipient;
    const rateChangeMailPage = new RateChangeMailPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await rateChangeMailPage.prepareRateChangeMailCase();
      await use(rateChangeMailPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => rateChangeMailPage.restoreRateChangeMailCase(),
      ]);
    }
  },
});
