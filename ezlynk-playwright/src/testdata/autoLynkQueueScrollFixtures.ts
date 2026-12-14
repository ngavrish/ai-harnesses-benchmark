import { AutoLynkQueueScrollPage } from '../pages/AutoLynkQueueScrollPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { AUTO_LYNK_QUEUE_SCROLL as data } from './autoLynkQueueScroll.js';

/**
 * Фикстура кейса AA-900895-001: вход техником A и вкладка QUEUE с записями больше одного экрана
 * до теста; кейс данные не меняет, Cleanup только отключает отслеживание ответов списка.
 */
export const test = defineTest.extend<{ autoLynkQueueScrollPage: AutoLynkQueueScrollPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на возможную докупку VIN.
   */
  autoLynkQueueScrollPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const autoLynkQueueScrollPage = new AutoLynkQueueScrollPage(page, browser);
    try {
      await autoLynkQueueScrollPage.prepareCase();
      await use(autoLynkQueueScrollPage);
    } finally {
      await autoLynkQueueScrollPage.cleanUpCase();
    }
  },
});
