import { TierChangeMapsPage } from '../pages/TierChangeMapsPage.js';
import { TierChangeMapsRecipient } from '../pages/TierChangeMapsRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TIER_CHANGE_MAPS as data } from './tierChangeMaps.js';

/**
 * Фикстуры кейса AA-900687-001: техник B, авторизованный в отдельной сессии браузера (стартовая
 * страница "ECU Profiles"), и техник A после шары собственной копии "AAT-REAL ECMTCM 1" технику B
 * с тиром "Tier #3" (мапы "Tier #3" и "Tier #1" заполнены). Cleanup: ECU Editor закрывается, тир шары
 * возвращается на "Tier #3" + "Done", копия A этого прогона удаляется (вместе с шарой).
 */
export const test = defineTest.extend<{
  tierChangeRecipient: TierChangeMapsRecipient;
  tierChangePage: TierChangeMapsPage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  tierChangeRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new TierChangeMapsRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (копия, мапы тиров, шара с тиром "Tier #3") и техника B
   * (расшаренный профиль найден, стартовая страница "ECU Profiles"), после теста — Cleanup кейса
   * даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  tierChangePage: async ({ page, tierChangeRecipient }, use) => {
    const tierChangePage = new TierChangeMapsPage(page);
    let failure: unknown;
    try {
      await tierChangePage.prepareOwnerShare();
      await tierChangeRecipient.prepareSharedProfile();
      await use(tierChangePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => tierChangeRecipient.closeEditor(),
        () => tierChangePage.cleanUpOwnerShare(),
      ]);
    }
  },
});
