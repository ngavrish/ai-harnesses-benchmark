import { TierMapChangePage } from '../pages/TierMapChangePage.js';
import { TierMapChangeRecipient } from '../pages/TierMapChangeRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TIER_MAP_CHANGE as data } from './tierMapChange.js';

/**
 * Фикстуры кейса AA-900705-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * после шары собственной копии "AAT-REAL ECMTCM public" технику B с тиром "Tier #1"
 * (в тире только "Vehicle Speed Limits").
 * Cleanup: редакторы закрываются, копия прогона удаляется (вместе с её тирами и шарой).
 */
export const test = defineTest.extend<{
  tierMapChangeRecipient: TierMapChangeRecipient;
  tierMapChangePage: TierMapChangePage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  tierMapChangeRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new TierMapChangeRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (копия, VSL в "Tier #1", шара, тир "Tier #1") и техника B
   * (профиль найден, стартовая страница "ECU Profiles"), после теста — Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  tierMapChangePage: async ({ page, tierMapChangeRecipient }, use) => {
    const tierMapChangePage = new TierMapChangePage(page);
    let failure: unknown;
    try {
      await tierMapChangePage.prepareOwnerShare();
      await tierMapChangeRecipient.prepareSharedProfile();
      await use(tierMapChangePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => tierMapChangeRecipient.closeEditor(),
        () => tierMapChangePage.cleanUpOwnerShare(),
      ]);
    }
  },
});
