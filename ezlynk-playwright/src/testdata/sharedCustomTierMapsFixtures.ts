import { SharedCustomTierMapsPage } from '../pages/SharedCustomTierMapsPage.js';
import { SharedCustomTierMapsRecipient } from '../pages/SharedCustomTierMapsRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_CUSTOM_TIER_MAPS as data } from './sharedCustomTierMaps.js';

/**
 * Фикстуры кейса AA-900686-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * после шары собственной копии "AAT-REAL ECMTCM 1" технику B с тиром "Tier #3" (мапы кейса добавлены).
 * Cleanup: ECU Editor закрывается без сохранения, копия прогона удаляется (вместе с шарой).
 */
export const test = defineTest.extend<{
  sharedCustomTierRecipient: SharedCustomTierMapsRecipient;
  sharedCustomTierPage: SharedCustomTierMapsPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedCustomTierRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedCustomTierMapsRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (копия, мапы тира, шара, тир "Tier #3") и техника B (профиль
   * найден, стартовая страница "ECU Profiles"), после теста — Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  sharedCustomTierPage: async ({ page, sharedCustomTierRecipient }, use) => {
    const sharedCustomTierPage = new SharedCustomTierMapsPage(page);
    let failure: unknown;
    try {
      await sharedCustomTierPage.prepareOwnerShare();
      await sharedCustomTierRecipient.prepareSharedProfile();
      await use(sharedCustomTierPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedCustomTierRecipient.closeEditor(),
        () => sharedCustomTierPage.cleanUpOwnerShare(),
      ]);
    }
  },
});
