import { ConfigurationSectionsPage } from '../pages/ConfigurationSectionsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATION_SECTIONS as data } from './configurationSections.js';

/**
 * Фикстура кейса AA-901184-001: вход администратором и открытие страницы конфигурации
 * "Ford 2011-2012 6.7L PK/CC - Engine_081423" до теста. Cleanup не нужен: тест ничего не изменяет.
 */
export const test = defineTest.extend<{
  configurationSectionsPage: ConfigurationSectionsPage;
}>({
  /**
   * Готовит страницу конфигурации кейса.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationSectionsPage: async ({ page, browser }, use, info) => {
    // Вход администратора и загрузка списка на медленном стенде занимают больше 90 с.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationSectionsPage(page, browser);
    await configurationPage.prepareCase();
    await use(configurationPage);
  },
});
