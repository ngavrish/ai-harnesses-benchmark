import { CcpaConfirmationNoBackPage } from '../pages/CcpaConfirmationNoBackPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-901128-001: вход сотрудника поддержки и отправка формы CCPA до теста,
 * после теста — закрытие вкладки формы (Cleanup кейсом не требуется, заявку удалить нельзя).
 */
export const test = defineTest.extend<{ ccpaConfirmationNoBackPage: CcpaConfirmationNoBackPage }>({
  /**
   * Готовит открытую страницу подтверждения и закрывает её вкладку после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  ccpaConfirmationNoBackPage: async ({ page }, use) => {
    const ccpaConfirmationNoBackPage = new CcpaConfirmationNoBackPage(page);
    try {
      await ccpaConfirmationNoBackPage.prepareCase();
      await use(ccpaConfirmationNoBackPage);
    } finally {
      await ccpaConfirmationNoBackPage.cleanUp();
    }
  },
});
