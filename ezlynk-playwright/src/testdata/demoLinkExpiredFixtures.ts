import { DemoLinkExpiredPage } from '../pages/DemoLinkExpiredPage.js';
import { test as defineTest } from '../uiFixtures.js';

/** Подготовленная сессия кейса AA-900746-001. */
type DemoLinkExpiredSession = {
  /** Отдельная вкладка техника A для прямой ссылки на demo-профиль. */
  linkPage: DemoLinkExpiredPage;
};

/**
 * Фикстура кейса AA-900746-001: вход техником A со стартовой страницей "ECU Profiles" (таблица Cal ID
 * на вкладке PUBLIC) и новая вкладка для прямой ссылки; Cleanup закрывает эту вкладку даже при ошибке.
 * Тест ничего не создаёт и не меняет на стенде.
 */
export const test = defineTest.extend<{ demoLinkExpiredSession: DemoLinkExpiredSession }>({
  /**
   * Готовит сессию кейса и выполняет Cleanup.
   * @param fixtures — Страница техника.
   * @param use — Выполняет тест с подготовленной вкладкой.
   */
  demoLinkExpiredSession: async ({ page }, use) => {
    await new DemoLinkExpiredPage(page).prepareSession('public');
    const tab = await page.context().newPage();
    try {
      await use({ linkPage: new DemoLinkExpiredPage(tab) });
    } finally {
      await tab.close();
    }
  },
});
