import { SupportUserInformationPage } from '../pages/SupportUserInformationPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6.js';

/**
 * Фикстура кейса AA-901368-001.
 * Preconditions: вход эмплои администратора (SUPPORT_*), открыто окно "USER INFORMATION",
 * исходные имя и телефон зафиксированы.
 * Cleanup (finally): исходные значения вводятся в окне "USER INFORMATION" и сохраняются.
 */
export const test = defineTest.extend<{ supportUserInformationPage: SupportUserInformationPage }>({
  /**
   * Готовит окно "USER INFORMATION" эмплои администратора; после теста возвращает исходные значения.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  supportUserInformationPage: async ({ page }, use) => {
    const supportUserInformationPage = new SupportUserInformationPage(page);
    try {
      await supportUserInformationPage.prepareCase();
      await use(supportUserInformationPage);
    } finally {
      await supportUserInformationPage.restoreOriginalValues();
    }
  },
});
