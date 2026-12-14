import { SupportEmployeeLogsPage } from '../pages/SupportEmployeeLogsPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { SUPPORT_EMPLOYEE_LOGS as data } from './supportEmployeeLogs.js';

/** Фикстура кейса AA-901370-001: Preconditions до теста, Cleanup (удаление скачанного файла) после. */
export const test = defineTest.extend<{ supportEmployeeLogsPage: SupportEmployeeLogsPage }>({
  /**
   * Входит сотрудником поддержки и открывает страницу "Mobile and AA Logs"; после теста
   * удаляет скачанный файл лога из папки загрузок.
   * @param fixtures — Браузерная страница сотрудника поддержки.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  supportEmployeeLogsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const logsPage = new SupportEmployeeLogsPage(page);
    try {
      await logsPage.prepareCase();
      await use(logsPage);
    } finally {
      await logsPage.deleteDownloadedFile();
    }
  },
});
