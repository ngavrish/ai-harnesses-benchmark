import { EcuProfileShareDeletePage } from '../pages/EcuProfileShareDeletePage.w4.js';
import { ShareDeleteRecipientTechnician } from '../pages/ShareDeleteRecipientTechnician.w4.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SHARE_DELETE as data } from './ecuProfileShareDelete.w4.js';

/**
 * Фикстуры кейса AA-900875-001: техник B в отдельной сессии браузера и вкладка "SHARED BY ME"
 * техника A после шары профиля технику B и копий техника B.
 * Cleanup: остатки шары ("Delete shares") и копий кейса, если тест упал до их удаления.
 */
export const test = defineTest.extend<{
  shareDeleteRecipient: ShareDeleteRecipientTechnician;
  shareDeletePage: EcuProfileShareDeletePage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  shareDeleteRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ShareDeleteRecipientTechnician(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanUpCopies(), () => recipient.cleanCase()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и B и Cleanup шары после теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовой вкладкой "SHARED BY ME".
   * @param testInfo — Данные теста: номер повтора.
   */
  shareDeletePage: async ({ page, shareDeleteRecipient }, use, testInfo) => {
    const shareDeletePage = new EcuProfileShareDeletePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await shareDeletePage.prepareShareDeleteCase(shareDeleteRecipient);
      await use(shareDeletePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => shareDeletePage.cleanUpShares(),
      ]);
    }
  },
});
