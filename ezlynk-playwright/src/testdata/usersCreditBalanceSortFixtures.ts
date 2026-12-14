import { UsersCreditBalanceSortPage } from '../pages/UsersCreditBalanceSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { USERS_CREDIT_BALANCE_SORT as data } from './usersCreditBalanceSort.js';

/**
 * Фикстура кейса AA-901245-001: до теста (Preconditions) входит администратором, открывает
 * "Users Credit Balance" и выводит кастомеров поиском; после теста (Cleanup) возвращает сортировку
 * "Name" по возрастанию.
 */
export const test = defineTest.extend<{ usersCreditBalanceSortPage: UsersCreditBalanceSortPage }>({
  /**
   * Готовит таблицу кастомеров и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  usersCreditBalanceSortPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const balancePage = new UsersCreditBalanceSortPage(page);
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
