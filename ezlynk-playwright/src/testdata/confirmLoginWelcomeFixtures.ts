import { ConfirmLoginWelcomePage } from '../pages/ConfirmLoginWelcomePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIRM_LOGIN_WELCOME as data } from './confirmLoginWelcome.js';

/**
 * Фикстура кейса AA-900008-001: Preconditions — Email прогона зарегистрирован на "Create a login",
 * не подтверждён, в ящике есть исходное письмо; Cleanup — удаление писем кейса из ящика
 * (подтверждение не откатывается).
 */
export const test = defineTest.extend<{ confirmLoginWelcomePage: ConfirmLoginWelcomePage }>({
  /**
   * Готовит неподтверждённый аккаунт с письмом и после теста удаляет письма кейса.
   * @param fixtures — Браузерная страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием письма).
   */
  confirmLoginWelcomePage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const confirmPage = new ConfirmLoginWelcomePage(page, request);
    try {
      await confirmPage.prepareResendCase();
      await use(confirmPage);
    } finally {
      await confirmPage.deleteCaseMails();
    }
  },
});
