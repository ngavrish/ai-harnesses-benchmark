import { SupportUserInformationReadOnlyPage } from '../pages/SupportUserInformationReadOnlyPage.js';
import { test as defineTest } from '../uiFixtures.w6.js';

/**
 * Фикстура кейса AA-901369-001.
 * Preconditions: вход эмплои администратора (SUPPORT_*), открыто окно "USER INFORMATION",
 * исходные Email и название компании зафиксированы.
 * Cleanup: данные не изменяются; страховочно возвращаются имя и телефон, если они менялись.
 */
export const test = defineTest.extend<{
  supportUserInformationReadOnlyPage: SupportUserInformationReadOnlyPage;
}>({
  /**
   * Готовит окно "USER INFORMATION" эмплои администратора.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  supportUserInformationReadOnlyPage: async ({ page }, use) => {
    const supportUserInformationReadOnlyPage = new SupportUserInformationReadOnlyPage(page);
    try {
      await supportUserInformationReadOnlyPage.prepareCase();
      await use(supportUserInformationReadOnlyPage);
    } finally {
      await supportUserInformationReadOnlyPage.restoreOriginalValues();
    }
  },
});
