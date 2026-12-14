import { EmployeesEmptyPlaceholderPage } from '../pages/EmployeesEmptyPlaceholderPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { EMPLOYEES_EMPTY_PLACEHOLDER as data } from './employeesEmptyPlaceholder.w5.js';

/**
 * Фикстура кейса AA-900793-001: до теста (Preconditions) готовит подтверждённого техника
 * без эмплои и открывает его страницу Customers; после теста (Cleanup) удаляет письма
 * подтверждения логина из ящика.
 */
export const test = defineTest.extend<{
  employeesEmptyPlaceholderPage: EmployeesEmptyPlaceholderPage;
}>({
  /**
   * Готовит страницу Customers техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  employeesEmptyPlaceholderPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeesEmptyPlaceholderPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await employeesPage.prepareCase();
      await use(employeesPage);
    } finally {
      // Cleanup: кейс данные стенда не меняет — удаляются только письма подтверждения логина техника.
      await employeesPage.cleanCase();
    }
  },
});
