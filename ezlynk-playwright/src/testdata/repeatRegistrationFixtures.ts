import { RepeatRegistrationPage } from '../pages/RepeatRegistrationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { REPEAT_REGISTRATION as data } from './repeatRegistration.js';

/**
 * Фикстура кейса AA-900005-001: Preconditions — неподтверждённый аккаунт для Email кейса,
 * ящик без писем кейса и открытая страница "Create a login" без авторизации;
 * Cleanup — удаление писем кейса из ящика (аккаунт остаётся для повторного прогона).
 */
export const test = defineTest.extend<{ repeatRegistrationPage: RepeatRegistrationPage }>({
  /**
   * Готовит страницу регистрации и после теста удаляет письма "Confirm your EZ LYNK login".
   * @param fixtures — Браузер, браузерная страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  repeatRegistrationPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const registrationPage = new RepeatRegistrationPage(page, request);
    try {
      await registrationPage.prepareCase(browser);
      await use(registrationPage);
    } finally {
      await registrationPage.deleteCaseMails();
    }
  },
});
