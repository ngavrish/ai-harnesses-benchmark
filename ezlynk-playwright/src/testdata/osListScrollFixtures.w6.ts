import { OsListScrollPage } from '../pages/OsListScrollPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901323-001: вход администратором в новом контексте и вкладка
 * "OPERATING SYSTEM" устройства "bengal" до теста. Cleanup кейсом не требуется: тест только
 * читает список версий.
 */
export const test = defineTest.extend<{ osListScrollPage: OsListScrollPage }>({
  /**
   * Готовит вкладку "OPERATING SYSTEM" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  osListScrollPage: async ({ page }, use) => {
    const osListScrollPage = new OsListScrollPage(page);
    let prepareError: unknown;
    try {
      await osListScrollPage.prepareCase();
      await use(osListScrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
