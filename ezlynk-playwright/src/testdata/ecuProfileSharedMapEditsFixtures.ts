import { EcuProfileSharedMapEditsPage } from '../pages/EcuProfileSharedMapEditsPage.js';
import { SharedMapEditsRecipient } from '../pages/SharedMapEditsRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SHARED_MAP_EDITS as data } from './ecuProfileSharedMapEdits.js';

/**
 * Фикстуры кейса AA-900762-001: техник B, авторизованный в отдельной сессии браузера, и техник A
 * с собственным профилем 1 и стартовой страницей "ECU Profiles".
 * Cleanup: ECU Editor закрывается, "Delete shares" в записи техника B, профиль 1 прогона удаляется.
 */
export const test = defineTest.extend<{
  sharedMapEditsRecipient: SharedMapEditsRecipient;
  sharedMapEditsPage: EcuProfileSharedMapEditsPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedMapEditsRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedMapEditsRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.closeSharedEditor(), () => context.close()]);
    }
  },
  /**
   * Выполняет Preconditions техника A (вход, собственный профиль 1, страница "ECU Profiles") и
   * Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест после Preconditions.
   */
  sharedMapEditsPage: async ({ page, sharedMapEditsRecipient }, use) => {
    const sharedMapEditsPage = new EcuProfileSharedMapEditsPage(page);
    let failure: unknown;
    try {
      // Техник B уже подготовлен своей фикстурой: шар профиля 1 ему нет — техник новый.
      await sharedMapEditsPage.prepareCase();
      await use(sharedMapEditsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sharedMapEditsRecipient.closeSharedEditor(),
        () => sharedMapEditsPage.cleanUpCase(),
      ]);
    }
  },
});
