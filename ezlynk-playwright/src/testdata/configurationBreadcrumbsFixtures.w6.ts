import { ConfigurationBreadcrumbsPage } from '../pages/ConfigurationBreadcrumbsPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { CONFIGURATION_BREADCRUMBS as data } from './configurationBreadcrumbs.js';

/**
 * Фикстура кейса AA-901183-001: вход администратором и открытие страницы конфигурации
 * "Ford 2011-2012 6.7L PK/CC - Engine_081423" до теста. Cleanup не нужен: тест ничего не изменяет.
 */
export const test = defineTest.extend<{
  configurationBreadcrumbsPage: ConfigurationBreadcrumbsPage;
}>({
  /**
   * Готовит страницу конфигурации кейса.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationBreadcrumbsPage: async ({ page, browser }, use, info) => {
    // Вход администратора и загрузка списка на медленном стенде занимают больше 90 с.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationBreadcrumbsPage(page, browser);
    await configurationPage.prepareCase();
    await use(configurationPage);
  },
});
