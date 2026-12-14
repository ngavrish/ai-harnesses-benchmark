import { ConfigurationRelinkConfirmPage } from '../pages/ConfigurationRelinkConfirmPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATION_RELINK_CONFIRM as data } from './configurationRelinkConfirm.js';

/**
 * Фикстура кейса AA-901190-001: вход администратором, своя TCM-конфигурация "AA-901190" с меткой прогона,
 * мастер "Link Cal IDs" с релинком F_F150_1820_30LA ("Yes" → "Next") на шаге "2. BASELINE PROCESSING DETAILS".
 * Cleanup: вернуть F_F150_1820_30LA к "Ford 2018-2019 3.0L Pickup - Transmission_032323" и удалить свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationRelinkConfirmPage: ConfigurationRelinkConfirmPage;
}>({
  /**
   * Готовит окно "2. BASELINE PROCESSING DETAILS" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationRelinkConfirmPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationRelinkConfirmPage(page, browser);
    try {
      await configurationPage.prepareCase();
      await use(configurationPage);
    } finally {
      await configurationPage.cleanUp();
    }
  },
});
