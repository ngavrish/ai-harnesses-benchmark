import { SupportAddFirmwarePage } from '../pages/SupportAddFirmwarePage.w3.js';
import { test as defineTest } from '../uiFixtures.w3.js';
import { SUPPORT_ADD_FIRMWARE as data } from './supportAddFirmware.w3.js';

/**
 * Фикстуры кейса AA-901373-001.
 * Preconditions: вход сотрудником поддержки на "Firmware Versions" (вкладка AUTO AGENT 3), проверка роли.
 * Cleanup: не требуется — созданная прошивка остаётся на стенде (удаление через UI недоступно).
 */
export const test = defineTest.extend<{ supportAddFirmwarePage: SupportAddFirmwarePage }>({
  /**
   * Готовит сессию сотрудника поддержки на странице "Firmware Versions".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  supportAddFirmwarePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const supportPage = new SupportAddFirmwarePage(page, data.baseUrl, data.supportAccount);
    await supportPage.prepareCase();
    await use(supportPage);
  },
});
