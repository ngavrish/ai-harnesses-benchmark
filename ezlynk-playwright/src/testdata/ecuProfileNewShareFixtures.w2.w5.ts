import { EcuProfileNewSharePage } from '../pages/EcuProfileNewSharePage.w2.w5.js';
import { ShareRecipientTechnician } from '../pages/ShareRecipientTechnician.w2.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_NEW_SHARE as data } from './ecuProfileNewShare.w5.js';

/**
 * Фикстуры кейса AA-900488-001: техник-получатель в отдельной сессии браузера и вкладка "INFO"
 * исходного профиля техника A с подготовленными папками и первой шарой получателю.
 * Cleanup: "Delete shares" получателю, профиль в корень Cal ID, удаление папок и писем.
 */
export const test = defineTest.extend<{
  shareRecipient: ShareRecipientTechnician;
  newSharePage: EcuProfileNewSharePage;
}>({
  /**
   * Готовит техника-получателя в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с сессией получателя.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  shareRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ShareRecipientTechnician(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => recipient.cleanCase()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса после теста.
   * @param fixtures — Браузерная страница теста и подготовленный получатель.
   * @param use — Выполняет тест со стартовой вкладкой "INFO" профиля "AAT-REAL ECMTCM 1".
   * @param testInfo — Данные теста: номер повтора.
   */
  newSharePage: async ({ page, shareRecipient }, use, testInfo) => {
    const newSharePage = new EcuProfileNewSharePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await newSharePage.prepareSenderCase(shareRecipient.email);
      await use(newSharePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => newSharePage.cleanUpCase(),
      ]);
    }
  },
});
