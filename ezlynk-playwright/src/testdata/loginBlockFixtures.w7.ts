import { LoginBlockPage } from '../pages/LoginBlockPage.w7.js';
import { test as defineTest } from '../uiFixtures.js';
import { LOGIN_BLOCK as data } from './loginBlock.w7.js';

/**
 * Фикстура кейса AA-900023-001: Preconditions — подтверждённый логин кейса с аккаунтами техника и
 * гостевого флит-менеджера, выход, страница "LOG IN TO EZ LYNK"; Cleanup — выход TECH_A,
 * "Unblock login" из последнего письма о блокировке, удаление писем о блокировке и подтверждения.
 */
export const test = defineTest.extend<{ loginBlockPage: LoginBlockPage }>({
  /**
   * Готовит логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  loginBlockPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const blockPage = new LoginBlockPage(page, request);
    try {
      await blockPage.prepareBlockCase(browser);
      await use(blockPage);
    } finally {
      await blockPage.cleanUpBlockCase();
    }
  },
});
