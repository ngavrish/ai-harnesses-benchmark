import { EcuProfileShareUsesPage } from '../pages/EcuProfileShareUsesPage.w7.js';
import { ShareUsesRecipientTechnician } from '../pages/ShareUsesRecipientTechnician.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SHARE_USES as data } from './ecuProfileShareUses.js';

/**
 * Фикстуры кейса AA-900854-001: техник B, подготовленный в отдельной сессии браузера,
 * и вкладка "SHARED BY ME" техника A без шар технику B.
 * Cleanup: "Delete shares" в записи техника B и "Delete" в окне "DELETE SHARES".
 */
export const test = defineTest.extend<{
  shareUsesRecipient: ShareUsesRecipientTechnician;
  shareUsesPage: EcuProfileShareUsesPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  shareUsesRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ShareUsesRecipientTechnician(await context.newPage());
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
   * @param use — Выполняет тест со стартовой вкладкой "SHARED BY ME".
   * @param testInfo — Данные теста: номер повтора.
   */
  shareUsesPage: async ({ page, shareUsesRecipient }, use, testInfo) => {
    const shareUsesPage = new EcuProfileShareUsesPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await shareUsesPage.prepareSharedByMe(shareUsesRecipient.email);
      await use(shareUsesPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => shareUsesPage.cleanUpShares(),
      ]);
    }
  },
});
