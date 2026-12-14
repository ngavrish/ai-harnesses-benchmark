import { SharedAddUsesGroupPage } from '../pages/SharedAddUsesGroupPage.js';
import { SharedAddUsesGroupRecipient } from '../pages/SharedAddUsesGroupRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_ADD_USES_GROUP as data } from './sharedAddUsesGroup.js';

/**
 * Фикстура кейса AA-900872-001: техник A на экране отдельной шары Cal ID F_SUPERDUTY_1112_67LCA
 * ("SHARED BY ME" → запись техника B) с зафиксированным uses группы "Unrated" (Y), техник B авторизован
 * в отдельном контексте браузера. Cleanup кейса: значение остаётся увеличенным на 3, поэтому после
 * теста закрывается только контекст техника B.
 */
export const test = defineTest.extend<{ sharedAddUsesGroupPage: SharedAddUsesGroupPage }>({
  /**
   * Готовит обе сессии и закрывает контекст техника B даже при ошибке.
   * @param fixtures — Браузерная страница техника A и браузер теста.
   * @param use — Выполняет тест с подготовленными сессиями.
   * @param testInfo — Данные теста: таймаут и номер повтора.
   */
  sharedAddUsesGroupPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const recipientContext = await browser.newContext({
      viewport: page.viewportSize() ?? undefined,
    });
    const recipient = new SharedAddUsesGroupRecipient(await recipientContext.newPage());
    const sharedAddUsesGroupPage = new SharedAddUsesGroupPage(
      page,
      testInfo.repeatEachIndex,
      recipient,
    );
    let failure: unknown;
    try {
      await sharedAddUsesGroupPage.prepareAddUsesCase();
      await use(sharedAddUsesGroupPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => recipientContext.close(),
      ]);
    }
  },
});
