import { CopyTierBeforeChangePage } from '../pages/CopyTierBeforeChangePage.w5-1.js';
import { CopyTierBeforeChangeRecipient } from '../pages/CopyTierBeforeChangeRecipient.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { COPY_TIER_BEFORE_CHANGE as data } from './copyTierBeforeChange.w5.js';

/**
 * Фикстуры кейса AA-900689-001: техник B, авторизованный в отдельной сессии браузера (стартовая
 * страница "ECU Profiles"), и техник A после шары профиля-оригинала технику B с тиром "Tier #3".
 * Cleanup: ECU Editor закрывается, копия "AA-900689 copy T3" техника B удаляется, тир шары
 * возвращается на "Tier #3" + "Done", профиль-оригинал A этого прогона удаляется.
 */
export const test = defineTest.extend<{
  copyTierRecipient: CopyTierBeforeChangeRecipient;
  copyTierPage: CopyTierBeforeChangePage;
}>({
  /**
   * Авторизует техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с авторизованным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  copyTierRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new CopyTierBeforeChangeRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (оригинал, мапы тира, шара с тиром "Tier #3") и техника B
   * (расшаренный профиль найден, стартовая страница "ECU Profiles"), после теста — Cleanup кейса
   * даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  copyTierPage: async ({ page, copyTierRecipient }, use) => {
    const copyTierPage = new CopyTierBeforeChangePage(page);
    let failure: unknown;
    try {
      await copyTierPage.prepareOwnerShare();
      await copyTierRecipient.prepareSharedProfile();
      await use(copyTierPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => copyTierRecipient.closeEditor(),
        () => copyTierRecipient.deleteOwnCopy(),
        () => copyTierPage.cleanUpOwnerShare(),
      ]);
    }
  },
});
