import { AdminCcpaColumnSortPage } from '../pages/AdminCcpaColumnSortPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { ADMIN_CCPA_COLUMN_SORT as data } from './adminCcpaColumnSort.w5.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901266-001: вход администратором и страница заявок
 * "Do Not Sell My Personal Info" ("Date" по убыванию) с различающимися датами, именами и Email;
 * Cleanup после теста — вернуть сортировку "Date" по убыванию.
 */
export const test = defineTest.extend<{ adminCcpaColumnSortPage: AdminCcpaColumnSortPage }>({
  /**
   * Готовит страницу заявок CCPA, после теста возвращает исходную сортировку и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на прокрутку всего списка.
   */
  adminCcpaColumnSortPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminCcpaColumnSortPage = new AdminCcpaColumnSortPage(page);
    let prepareError: unknown;
    try {
      await adminCcpaColumnSortPage.prepareCase();
      await use(adminCcpaColumnSortPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => adminCcpaColumnSortPage.restoreDefaultSort(),
      ]);
    }
  },
});
