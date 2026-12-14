import { SharedFullAccessMapsPage } from '../pages/SharedFullAccessMapsPage.js';
import { SharedFullAccessMapsRecipient } from '../pages/SharedFullAccessMapsRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_FULL_ACCESS_MAPS as data } from './sharedFullAccessMaps.js';

/**
 * Фикстуры кейса AA-900684-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * после шары собственной копии "AAT-REAL ECMTCM 1" технику B с тиром "Full access".
 * Cleanup: ECU Editor закрывается без сохранения, тир шары — "Tier #3" + "Done", копия прогона удаляется.
 */
export const test = defineTest.extend<{
  sharedFullAccessRecipient: SharedFullAccessMapsRecipient;
  sharedFullAccessPage: SharedFullAccessMapsPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedFullAccessRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedFullAccessMapsRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (копия, шара, тир "Full access") и техника B (профиль найден,
   * стартовая страница "ECU Profiles"), после теста — Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  sharedFullAccessPage: async ({ page, sharedFullAccessRecipient }, use) => {
    const sharedFullAccessPage = new SharedFullAccessMapsPage(page);
    let failure: unknown;
    try {
      await sharedFullAccessPage.prepareOwnerShare();
      await sharedFullAccessRecipient.prepareSharedProfile();
      await use(sharedFullAccessPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedFullAccessRecipient.closeEditor(),
        () => sharedFullAccessPage.cleanUpOwnerShare(),
      ]);
    }
  },
});
