import { EcuProfileOwnSharesBlockPage } from '../pages/EcuProfileOwnSharesBlockPage.js';
import { OwnSharesBlockRecipientTechnician } from '../pages/OwnSharesBlockRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OWN_SHARES_BLOCK as data } from './ecuProfileOwnSharesBlock.js';

/**
 * Фикстуры кейса AA-900358-001: второй получатель, подготовленный в отдельной сессии браузера,
 * и вкладка "TECH-TO-TECH SHARING (2)" собственной копии техника A.
 * Cleanup: шары, описание "Rate A", uses техника B, копия кейса и письма.
 */
export const test = defineTest.extend<{
  ownSharesBlockRecipient: OwnSharesBlockRecipientTechnician;
  ownSharesBlockPage: EcuProfileOwnSharesBlockPage;
}>({
  /**
   * Готовит второго получателя в отдельном контексте браузера: подтверждённый логин техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным получателем.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  ownSharesBlockRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new OwnSharesBlockRecipientTechnician(await context.newPage());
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
   * @param fixtures — Браузерная страница теста и подготовленный получатель.
   * @param use — Выполняет тест со стартовой вкладкой "TECH-TO-TECH SHARING (2)".
   */
  ownSharesBlockPage: async ({ page, ownSharesBlockRecipient }, use) => {
    const ownSharesBlockPage = new EcuProfileOwnSharesBlockPage(page);
    let failure: unknown;
    try {
      await ownSharesBlockPage.prepareOwnSharesBlockCase(ownSharesBlockRecipient.email);
      await use(ownSharesBlockPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => ownSharesBlockPage.cleanUpOwnSharesBlockCase(),
      ]);
    }
  },
});
