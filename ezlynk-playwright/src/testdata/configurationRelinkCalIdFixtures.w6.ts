import { ConfigurationRelinkCalIdPage } from '../pages/ConfigurationRelinkCalIdPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { CONFIGURATION_RELINK_CAL_ID as data } from './configurationRelinkCalId.w6.js';

/**
 * Фикстура кейса AA-901186-001: вход администратором, своя TCM-конфигурация "AA-901186 config" с меткой
 * прогона и открытая страница этой конфигурации. Cleanup: "Cancel" открытого окна и удаление конфигурации.
 */
export const test = defineTest.extend<{
  configurationRelinkCalIdPage: ConfigurationRelinkCalIdPage;
}>({
  /**
   * Готовит страницу конфигурации кейса и убирает свою конфигурацию после теста.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationRelinkCalIdPage: async ({ page, browser }, use, info) => {
    // Вход, скачивание файла, мастер создания и удаление на медленном стенде занимают несколько минут.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationRelinkCalIdPage(page, browser);
    try {
      await configurationPage.prepareCase();
      await use(configurationPage);
    } finally {
      await configurationPage.cleanUp();
    }
  },
});
