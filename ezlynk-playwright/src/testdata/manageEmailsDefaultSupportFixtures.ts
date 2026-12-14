import { ManageEmailsDefaultSupportPage } from '../pages/ManageEmailsDefaultSupportPage.js';
import { test as defineTest } from '../uiFixtures.w6.js';
import { MANAGE_EMAILS_DEFAULT_SUPPORT as data } from './manageEmailsDefaultSupport.js';

/**
 * Фикстура кейса AA-901238-001: Preconditions до теста. Данные не изменяются, очистка не требуется.
 */
export const test = defineTest.extend<{
  manageEmailsDefaultSupportPage: ManageEmailsDefaultSupportPage;
}>({
  /**
   * Входит администратором и открывает раздел "Manage Emails".
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  manageEmailsDefaultSupportPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const manageEmailsPage = new ManageEmailsDefaultSupportPage(page);
    await manageEmailsPage.prepareCase();
    await use(manageEmailsPage);
  },
});
