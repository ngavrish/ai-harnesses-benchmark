import { AutoLynkHistoryEmptyPage } from '../pages/AutoLynkHistoryEmptyPage.js';
import { test as defineTest } from '../uiFixtures.w6.js';

/**
 * Фикстура кейса AA-900918-001: до теста (Preconditions) входит техником B и открывает вкладку "HISTORY"
 * раздела "Auto Lynk". Cleanup не требуется: кейс данные стенда не изменяет.
 */
export const test = defineTest.extend<{
  autoLynkHistoryEmptyPage: AutoLynkHistoryEmptyPage;
}>({
  /**
   * Готовит вкладку "HISTORY" техника B.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkHistoryEmptyPage: async ({ page }, use) => {
    const historyPage = new AutoLynkHistoryEmptyPage(page);
    await historyPage.prepareCase();
    await use(historyPage);
  },
});
