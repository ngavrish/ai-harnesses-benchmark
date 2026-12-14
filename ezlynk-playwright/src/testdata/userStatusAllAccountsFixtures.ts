import { UserStatusAllAccountsPage } from '../pages/UserStatusAllAccountsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { USER_STATUS_ALL_ACCOUNTS as data } from './userStatusAllAccounts.js';

/**
 * Фикстура кейса AA-901142-001: Preconditions — собственный пользователь прогона с аккаунтами техника и
 * флит-менеджера, администратор на странице результатов глобального поиска по его Email; Cleanup — возврат
 * статуса "Active" (если тест остановился в "Not active") и удаление писем подтверждения.
 */
export const test = defineTest.extend<{ userStatusAllAccountsPage: UserStatusAllAccountsPage }>({
  /**
   * Готовит пользователя кейса и выполняет Cleanup после теста.
   * @param fixtures — Страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут, номер повтора и попытки).
   */
  userStatusAllAccountsPage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const admin = new UserStatusAllAccountsPage(page, request);
    try {
      await admin.prepareStatusCase(testInfo.repeatEachIndex, testInfo.retry);
      await use(admin);
    } finally {
      await admin.cleanUpStatusCase();
    }
  },
});
