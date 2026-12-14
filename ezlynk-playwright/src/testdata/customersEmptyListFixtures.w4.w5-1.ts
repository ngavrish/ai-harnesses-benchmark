import { CustomersEmptyListPage } from '../pages/CustomersEmptyListPage.w4.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { CUSTOMERS_EMPTY_LIST as data } from './customersEmptyList.w5.js';

/**
 * Фикстура кейса AA-900113-001: до теста (Preconditions) готовит подтверждённого техника кейса
 * без кастомеров и открывает его портал; после теста (Cleanup) удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  customersEmptyListPage: CustomersEmptyListPage;
}>({
  /**
   * Готовит портал техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  customersEmptyListPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const customersPage = new CustomersEmptyListPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await customersPage.prepareCase();
      await use(customersPage);
    } finally {
      await customersPage.cleanCase();
    }
  },
});
