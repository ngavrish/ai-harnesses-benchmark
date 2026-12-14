import { FirmwareAgentTabsPage } from '../pages/FirmwareAgentTabsPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { FIRMWARE_AGENT_TABS as data } from './firmwareAgentTabs.js';

/**
 * Фикстура кейса AA-901154-001: до теста (Preconditions) входит администратором в раздел
 * "Firmware Versions" и фиксирует исходную вкладку; после теста (Cleanup) возвращает её.
 */
export const test = defineTest.extend<{ firmwareAgentTabsPage: FirmwareAgentTabsPage }>({
  /**
   * Готовит раздел "Firmware Versions" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  firmwareAgentTabsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const tabsPage = new FirmwareAgentTabsPage(page);
    try {
      await tabsPage.prepareCase();
      await use(tabsPage);
    } finally {
      await tabsPage.cleanCase();
    }
  },
});
