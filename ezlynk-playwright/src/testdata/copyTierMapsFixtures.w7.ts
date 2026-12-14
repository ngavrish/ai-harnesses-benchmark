import { CopyTierMapsPage } from '../pages/CopyTierMapsPage.w7.js';
import { CopyTierMapsRecipient } from '../pages/CopyTierMapsRecipient.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { COPY_TIER_MAPS as data } from './copyTierMaps.w7.js';

/**
 * Фикстуры кейса AA-900688-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * после шары профиля-оригинала технику B с тиром "Tier #3" (мапы кейса добавлены); техник B создал
 * копию "AAT-REAL B copy T3". Cleanup: ECU Editor закрывается без сохранения, копия B и
 * профиль-оригинал A этого прогона удаляются.
 */
export const test = defineTest.extend<{
  copyTierRecipient: CopyTierMapsRecipient;
  copyTierPage: CopyTierMapsPage;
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
    const recipient = new CopyTierMapsRecipient(await context.newPage());
    try {
      await recipient.logIn();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (оригинал, мапы тира, шара, тир "Tier #3") и техника B (копия
   * кейса, стартовая страница "ECU Profiles"), после теста — Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста и авторизованный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  copyTierPage: async ({ page, copyTierRecipient }, use) => {
    const copyTierPage = new CopyTierMapsPage(page);
    let failure: unknown;
    try {
      await copyTierPage.prepareOwnerShare();
      await copyTierRecipient.prepareCaseCopy();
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
