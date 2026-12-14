import { ConfigurationRelinkYesPage } from '../pages/ConfigurationRelinkYesPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { CONFIGURATION_RELINK_YES as data } from './configurationRelinkYes.js';

/**
 * Фикстура кейса AA-901189-001: вход администратором, страница конфигурации, окно "1. LINK CAL IDS"
 * с полем подтверждения релинка F_F150_1820_30LA. Cleanup: закрыть окно без "Confirm" и проверить привязку.
 */
export const test = defineTest.extend<{
  configurationRelinkYesPage: ConfigurationRelinkYesPage;
}>({
  /**
   * Готовит окно "Link Cal IDs" с полем подтверждения релинка и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationRelinkYesPage: async ({ page, browser }, use, info) => {
    // Вход и загрузка списка конфигураций на медленном стенде занимают до нескольких минут.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationRelinkYesPage(page, browser);
    try {
      await configurationPage.prepareCase();
      await use(configurationPage);
    } finally {
      await configurationPage.cleanUp();
    }
  },
});
