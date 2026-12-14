import { AdminCcpaDefaultSortPage } from '../pages/AdminCcpaDefaultSortPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { ADMIN_CCPA_DEFAULT_SORT as data } from './adminCcpaDefaultSort.w5.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901263-001: вход администратором и страница заявок
 * "Do Not Sell My Personal Info" с исходной сортировкой и различающимися датами.
 * Cleanup кейсом не требуется: тест только читает таблицу.
 */
export const test = defineTest.extend<{ adminCcpaDefaultSortPage: AdminCcpaDefaultSortPage }>({
  /**
   * Готовит страницу заявок CCPA и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на прокрутку всего списка.
   */
  adminCcpaDefaultSortPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminCcpaDefaultSortPage = new AdminCcpaDefaultSortPage(page);
    let prepareError: unknown;
    try {
      await adminCcpaDefaultSortPage.prepareCase();
      await use(adminCcpaDefaultSortPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
