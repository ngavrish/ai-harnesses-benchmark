import { ShareMailProfilesPage } from '../pages/ShareMailProfilesPage.js';
import { ShareMailRecipientTechnician } from '../pages/ShareMailRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARE_MAIL_PROFILES as data } from './shareMailProfiles.js';

/**
 * Фикстуры кейса AA-900095-001: техник B, подготовленный в отдельной сессии браузера, и техник A
 * на вкладке "INFO" профиля "AAT-REAL ECM only" с телефоном +12025550195 и включённым
 * "Display phone in emails". Cleanup: "Delete shares" в записи техника B, исходные телефон
 * и переключатель, удаление писем технику B.
 */
export const test = defineTest.extend<{
  shareMailRecipient: ShareMailRecipientTechnician;
  shareMailPage: ShareMailProfilesPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  shareMailRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ShareMailRecipientTechnician(await context.newPage());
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
   * @param use — Выполняет тест со стартовой вкладкой "INFO".
   * @param testInfo — Данные теста: номер повтора.
   */
  shareMailPage: async ({ page, shareMailRecipient }, use, testInfo) => {
    const shareMailPage = new ShareMailProfilesPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await shareMailPage.prepareShareMailCase(shareMailRecipient.email);
      await use(shareMailPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => shareMailPage.cleanUpShareMailCase(),
      ]);
    }
  },
});
