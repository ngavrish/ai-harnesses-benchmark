import { AutoLynkQueueEmptyPage } from '../pages/AutoLynkQueueEmptyPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';

/**
 * Фикстура кейса AA-900891-001: до теста (Preconditions) входит техником B и открывает вкладку
 * "QUEUE" раздела "Auto Lynk". Кейс данные стенда не меняет, Cleanup не требуется.
 */
export const test = defineTest.extend<{ autoLynkQueueEmptyPage: AutoLynkQueueEmptyPage }>({
  /**
   * Готовит вкладку QUEUE техника B.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkQueueEmptyPage: async ({ page }, use) => {
    const autoLynkQueueEmptyPage = new AutoLynkQueueEmptyPage(page);
    await autoLynkQueueEmptyPage.prepareCase();
    await use(autoLynkQueueEmptyPage);
  },
});
