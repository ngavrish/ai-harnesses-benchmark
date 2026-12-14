import { NotActiveLoginPage } from '../pages/NotActiveLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { LOGIN_UNBLOCK as unblock } from './loginUnblock.js';

/**
 * Фикстура кейса AA-900027-001: Preconditions — подтверждённый техник кейса выбрал портал техника
 * в браузере теста, заполнил форму регистрации техника и вышел; Cleanup — возврат статуса "Active"
 * (если тест остановился в "Not active"), выход из аккаунта пользователя и удаление писем подтверждения.
 */
export const test = defineTest.extend<{ notActiveLoginPage: NotActiveLoginPage }>({
  /**
   * Готовит логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  notActiveLoginPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(unblock.testTimeoutMs);
    const loginPage = new NotActiveLoginPage(page, request);
    try {
      await loginPage.prepareNotActiveCase();
      await use(loginPage);
    } finally {
      await loginPage.cleanUpNotActiveCase(browser);
    }
  },
});
