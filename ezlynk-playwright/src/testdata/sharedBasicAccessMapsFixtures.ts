import { SharedBasicAccessMapsPage } from '../pages/SharedBasicAccessMapsPage.js';
import { SharedBasicAccessMapsRecipient } from '../pages/SharedBasicAccessMapsRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_BASIC_ACCESS_MAPS as data } from './sharedBasicAccessMaps.js';

/**
 * Фикстуры кейса AA-900685-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * после шары собственной копии "AAT-REAL RAM 4MB" технику B с тиром "Basic access".
 * Cleanup: ECU Editor закрывается без сохранения, копия прогона удаляется (вместе с шарой).
 */
export const test = defineTest.extend<{
  sharedBasicAccessRecipient: SharedBasicAccessMapsRecipient;
  sharedBasicAccessPage: SharedBasicAccessMapsPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedBasicAccessRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedBasicAccessMapsRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (копия, шара, тир "Basic access") и техника B (профиль найден,
   * стартовая страница "ECU Profiles"), после теста — Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  sharedBasicAccessPage: async ({ page, sharedBasicAccessRecipient }, use) => {
    const sharedBasicAccessPage = new SharedBasicAccessMapsPage(page);
    let failure: unknown;
    try {
      await sharedBasicAccessPage.prepareOwnerShare();
      await sharedBasicAccessRecipient.prepareSharedProfile();
      await use(sharedBasicAccessPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedBasicAccessRecipient.closeEditor(),
        () => sharedBasicAccessPage.cleanUpOwnerShare(),
      ]);
    }
  },
});
