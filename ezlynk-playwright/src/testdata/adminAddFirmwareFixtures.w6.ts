import { AdminAddFirmwarePage } from '../pages/AdminAddFirmwarePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { ADMIN_ADD_FIRMWARE as data } from './adminAddFirmware.w6.js';

/**
 * Фикстуры кейса AA-901160-001.
 * Preconditions: вход администратором на "Firmware Versions" (вкладка AUTO AGENT 3), проверка роли.
 * Cleanup: не требуется — созданная прошивка остаётся на стенде (удаление через UI недоступно).
 */
export const test = defineTest.extend<{ adminAddFirmwarePage: AdminAddFirmwarePage }>({
  /**
   * Готовит сессию администратора на странице "Firmware Versions".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  adminAddFirmwarePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminPage = new AdminAddFirmwarePage(page, data.baseUrl, data.adminAccount);
    await adminPage.prepareCase();
    await use(adminPage);
  },
});
