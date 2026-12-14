import { TechCcpaLinkOpensPage } from '../pages/TechCcpaLinkOpensPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-901123-001: до теста (Preconditions) вход техником A и стартовая страница;
 * после теста (Cleanup) возврат на стартовую страницу кнопкой "Назад" браузера. Данные кейс не меняет.
 */
export const test = defineTest.extend<{ techCcpaLinkOpensPage: TechCcpaLinkOpensPage }>({
  /**
   * Готовит стартовую страницу техника A и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  techCcpaLinkOpensPage: async ({ page }, use) => {
    const techCcpaLinkOpensPage = new TechCcpaLinkOpensPage(page);
    try {
      await techCcpaLinkOpensPage.prepareCase();
      await use(techCcpaLinkOpensPage);
    } finally {
      await techCcpaLinkOpensPage.goBackToStartPage();
    }
  },
});
