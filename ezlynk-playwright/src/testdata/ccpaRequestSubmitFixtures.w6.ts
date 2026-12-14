import { CcpaRequestSubmitPage } from '../pages/CcpaRequestSubmitPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';

/**
 * Фикстура кейса AA-901125-001: до теста (Preconditions) вход сотрудником поддержки и форма CCPA;
 * после теста (Cleanup) закрывает вкладку формы и контекст администратора.
 * Заявка остаётся в списке администратора — удалить её через интерфейс нельзя.
 */
export const test = defineTest.extend<{ ccpaRequestSubmitPage: CcpaRequestSubmitPage }>({
  /**
   * Готовит форму CCPA сотрудника поддержки и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте (номер повтора для уникального Email).
   */
  ccpaRequestSubmitPage: async ({ page }, use, testInfo) => {
    const ccpaRequestSubmitPage = new CcpaRequestSubmitPage(page, testInfo.repeatEachIndex);
    try {
      await ccpaRequestSubmitPage.prepareCase();
      await use(ccpaRequestSubmitPage);
    } finally {
      await ccpaRequestSubmitPage.closeCaseTabs();
    }
  },
});
