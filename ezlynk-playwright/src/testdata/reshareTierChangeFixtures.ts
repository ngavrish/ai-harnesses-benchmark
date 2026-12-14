import { ReshareTierChangePage } from '../pages/ReshareTierChangePage.js';
import { ReshareTierRecipientAccount } from '../pages/ReshareTierRecipientAccount.js';
import { ReshareTierRecipientTechnician } from '../pages/ReshareTierRecipientTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RESHARE_TIER_CHANGE as data } from './reshareTierChange.js';

/**
 * Фикстуры кейса AA-900490-001: свой техник B (регистрация и подтверждение на адресе ящика IMAP),
 * авторизованный в отдельной сессии браузера, и техник A после шары профиля технику B с "Basic access".
 * Cleanup: "Delete shares" для техника B кейса.
 */
export const test = defineTest.extend<{
  reshareTierRecipient: ReshareTierRecipientTechnician;
  reshareTierPage: ReshareTierChangePage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  reshareTierRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const registration = await browser.newContext();
    const account = new ReshareTierRecipientAccount(await registration.newPage());
    try {
      await account.prepareRecipient();
    } finally {
      await registration.close();
    }
    const context = await browser.newContext();
    const recipient = new ReshareTierRecipientTechnician(await context.newPage());
    try {
      await recipient.logIn(account.email);
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (шара с "Basic access") и техника B (количество профилей,
   * стартовая корневая папка Cal ID), после теста — Cleanup кейса.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   * @param testInfo — Данные теста: номер повтора.
   */
  reshareTierPage: async ({ page, reshareTierRecipient }, use, testInfo) => {
    const reshareTierPage = new ReshareTierChangePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await reshareTierPage.prepareBasicShare(reshareTierRecipient.email);
      await reshareTierRecipient.prepareRootFolder();
      await use(reshareTierPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => reshareTierPage.deleteRecipientShares(),
      ]);
    }
  },
});
