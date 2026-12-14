import { SupportPersonnelSortPage } from '../pages/SupportPersonnelSortPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_PERSONNEL_SORT as data } from './supportPersonnelSort.w5.js';

/**
 * Фикстура кейса AA-901197-001: до теста (Preconditions) входит администратором и готовит трёх
 * сотрудников поддержки кейса (Active, Not active, разные даты регистрации) с "Show not active" и поиском
 * по своей метке; после теста (Cleanup) возвращает сортировку "Employee's Name" по возрастанию, удаляет
 * своих сотрудников и письма, очищает поиск и снимает "Show not active".
 */
export const test = defineTest.extend<{ supportPersonnelSortPage: SupportPersonnelSortPage }>({
  /**
   * Готовит страницу "Manage Support Personnel" и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адресов сотрудников).
   */
  supportPersonnelSortPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const personnelPage = new SupportPersonnelSortPage(
      page,
      browser,
      info.repeatEachIndex + info.retry * 100,
    );
    let prepareError: unknown;
    try {
      await personnelPage.prepareCase();
      await use(personnelPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => personnelPage.cleanUpCase(),
      ]);
    }
  },
});
