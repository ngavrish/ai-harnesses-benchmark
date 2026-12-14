import { ShareRootFlatteningPage } from '../pages/ShareRootFlatteningPage.js';
import { ShareRootFlatteningRecipient } from '../pages/ShareRootFlatteningRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARE_ROOT_FLATTENING as data } from './shareRootFlattening.js';

/**
 * Фикстуры кейса AA-900492-001: техник-получатель, подготовленный в отдельной сессии браузера,
 * и таблица корневой папки Cal ID техника A с копией в корне и папкой кейса с копией внутри.
 * Cleanup: "Delete shares" получателю, удаление папки кейса и копий прогона.
 */
export const test = defineTest.extend<{
  rootFlatteningRecipient: ShareRootFlatteningRecipient;
  rootFlatteningPage: ShareRootFlatteningPage;
}>({
  /**
   * Готовит получателя в отдельном контексте браузера: подтверждённый логин с аккаунтом техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным получателем.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  rootFlatteningRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ShareRootFlatteningRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanCase()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и Cleanup кейса после теста, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста и подготовленный получатель.
   * @param use — Выполняет тест со стартовой таблицей корневой папки Cal ID.
   * @param testInfo — Данные теста: номер повтора.
   */
  rootFlatteningPage: async ({ page, rootFlatteningRecipient }, use, testInfo) => {
    const rootFlatteningPage = new ShareRootFlatteningPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await rootFlatteningPage.prepareRootFlatteningCase(rootFlatteningRecipient.email);
      await use(rootFlatteningPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => rootFlatteningPage.cleanUpRootFlatteningCase(),
      ]);
    }
  },
});
