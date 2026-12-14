import { WhatsNewPage } from '../pages/WhatsNewPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901130-001: вход техником A и загрузка стартовой страницы "Customers" до теста;
 * Cleanup — закрыть окно "WHAT'S NEW" крестиком.
 */
export const test = defineTest.extend<{ whatsNewPage: WhatsNewPage }>({
  /**
   * Готовит стартовую страницу техника, после теста закрывает окно и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  whatsNewPage: async ({ page }, use) => {
    const whatsNewPage = new WhatsNewPage(page);
    let prepareError: unknown;
    try {
      await whatsNewPage.prepareCase();
      await use(whatsNewPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => whatsNewPage.closeWhatsNew(),
      ]);
    }
  },
});
