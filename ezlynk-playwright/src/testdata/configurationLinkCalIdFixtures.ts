import { ConfigurationLinkCalIdPage } from '../pages/ConfigurationLinkCalIdPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATION_LINK_CAL_ID as data } from './configurationLinkCalId.js';

/**
 * Фикстура кейса AA-901185-001: вход администратором, своя конфигурация "AA-901185" с меткой прогона
 * и открытая страница этой конфигурации. Cleanup по кейсу нет: отвязки Cal ID в интерфейсе нет,
 * а конфигурацию с привязанными Cal ID стенд удалить не даёт.
 */
export const test = defineTest.extend<{
  configurationLinkCalIdPage: ConfigurationLinkCalIdPage;
}>({
  /**
   * Готовит страницу конфигурации кейса.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationLinkCalIdPage: async ({ page, browser }, use, info) => {
    // Вход, скачивание файла и мастер создания конфигурации на медленном стенде занимают несколько минут.
    info.setTimeout(data.testTimeoutMs);
    const configurationPage = new ConfigurationLinkCalIdPage(page, browser);
    await configurationPage.prepareCase();
    await use(configurationPage);
  },
});
