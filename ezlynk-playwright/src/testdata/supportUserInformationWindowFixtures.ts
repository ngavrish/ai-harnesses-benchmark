import { SupportUserInformationWindowPage } from '../pages/SupportUserInformationWindowPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-901367-001: вход сотрудника поддержки и заполненный телефон до теста;
 * Cleanup (закрыть окно, вернуть исходный телефон общей учётной записи) — после теста.
 */
export const test = defineTest.extend<{
  supportUserInformationWindowPage: SupportUserInformationWindowPage;
}>({
  /**
   * Готовит страницу сотрудника поддержки и убирает изменения после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  supportUserInformationWindowPage: async ({ page }, use) => {
    const supportUserInformationWindowPage = new SupportUserInformationWindowPage(page);
    try {
      await supportUserInformationWindowPage.prepareCase();
      await use(supportUserInformationWindowPage);
    } finally {
      await supportUserInformationWindowPage.cleanUp();
    }
  },
});
