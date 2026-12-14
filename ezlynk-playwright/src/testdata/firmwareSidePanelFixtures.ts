import { FirmwareSidePanelPage } from '../pages/FirmwareSidePanelPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FIRMWARE_SIDE_PANEL as data } from './firmwareSidePanel.js';

/**
 * Фикстура кейса AA-901158-001: до теста (Preconditions) входит администратором в раздел
 * "Firmware Versions" на вкладку "AUTO AGENT 3"; после теста (Cleanup) закрывает боковую панель.
 */
export const test = defineTest.extend<{ firmwareSidePanelPage: FirmwareSidePanelPage }>({
  /**
   * Готовит вкладку "AUTO AGENT 3" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  firmwareSidePanelPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const panelPage = new FirmwareSidePanelPage(page);
    try {
      await panelPage.prepareCase();
      await use(panelPage);
    } finally {
      await panelPage.cleanCase();
    }
  },
});
