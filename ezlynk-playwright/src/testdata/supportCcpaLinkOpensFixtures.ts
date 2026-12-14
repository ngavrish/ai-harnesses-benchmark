import { SupportCcpaLinkOpensPage } from '../pages/SupportCcpaLinkOpensPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-901122-001: вход сотрудника поддержки и стартовая страница до теста,
 * Cleanup после теста — возврат на стартовую страницу (закрытие вкладки CCPA).
 */
export const test = defineTest.extend<{ supportCcpaLinkOpensPage: SupportCcpaLinkOpensPage }>({
  /**
   * Готовит страницу сотрудника поддержки после входа и убирает вкладку CCPA после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  supportCcpaLinkOpensPage: async ({ page }, use) => {
    const supportCcpaLinkOpensPage = new SupportCcpaLinkOpensPage(page);
    try {
      await supportCcpaLinkOpensPage.prepareCase();
      await use(supportCcpaLinkOpensPage);
    } finally {
      await supportCcpaLinkOpensPage.cleanUp();
    }
  },
});
