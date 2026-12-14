import { UsersCreditBalanceSearchPage } from '../pages/UsersCreditBalanceSearchPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { USERS_CREDIT_BALANCE_SEARCH as data } from './usersCreditBalanceSearch.js';

/**
 * Фикстура кейса AA-901244-001: до теста (Preconditions) входит администратором, открывает
 * "Users Credit Balance" и записывает данные кейса; после теста (Cleanup) очищает поиск кнопкой "×".
 */
export const test = defineTest.extend<{
  usersCreditBalanceSearchPage: UsersCreditBalanceSearchPage;
}>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  usersCreditBalanceSearchPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const balancePage = new UsersCreditBalanceSearchPage(page);
    let prepareError: unknown;
    try {
      await balancePage.prepareCase();
      await use(balancePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => balancePage.cleanUpCase(),
      ]);
    }
  },
});
