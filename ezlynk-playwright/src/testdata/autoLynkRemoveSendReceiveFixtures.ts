import { AutoLynkRemoveSendReceivePage } from '../pages/AutoLynkRemoveSendReceivePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900912-001: вход техником A, покупка записи "Send & Receive" и запись баланса
 * до теста; удаление оставшейся записи и возврат добавленных токенов после теста.
 */
export const test = defineTest.extend<{
  autoLynkRemoveSendReceivePage: AutoLynkRemoveSendReceivePage;
}>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkRemoveSendReceivePage: async ({ page, browser }, use) => {
    const autoLynkRemoveSendReceivePage = new AutoLynkRemoveSendReceivePage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkRemoveSendReceivePage.prepareCase();
      await use(autoLynkRemoveSendReceivePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkRemoveSendReceivePage.cleanUpCase(),
      ]);
    }
  },
});
