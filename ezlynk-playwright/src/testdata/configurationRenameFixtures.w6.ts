import { ConfigurationRenamePage } from '../pages/ConfigurationRenamePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { CONFIGURATION_RENAME as data } from './configurationRename.w6.js';

/**
 * Фикстура кейса AA-901191-001: вход администратором, своя TCM-конфигурация "AA-901191" с меткой
 * прогона и открытая страница этой конфигурации. Cleanup: возврат исходного имени и удаление конфигурации.
 */
export const test = defineTest.extend<{
  configurationRenamePage: ConfigurationRenamePage;
}>({
  /**
   * Готовит страницу конфигурации кейса и убирает свою конфигурацию после теста.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationRenamePage: async ({ page, browser }, use, info) => {
    // Вход, скачивание файла, мастер создания, переименование и удаление на медленном стенде занимают минуты.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationRenamePage(page, browser);
    try {
      await configurationPage.prepareCase();
      await use(configurationPage);
    } finally {
      await configurationPage.cleanUp();
    }
  },
});
