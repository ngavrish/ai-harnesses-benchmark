import { ConfigurationListScrollPage } from '../pages/ConfigurationListScrollPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATION_LIST_SCROLL as data } from './configurationListScroll.js';

/**
 * Фикстура кейса AA-900625-001: Preconditions до теста. Данные кейс не меняет,
 * поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ configurationListScrollPage: ConfigurationListScrollPage }>(
  {
    /**
     * Входит техником A, открывает "Configurations", фиксирует эталонный порядок списка
     * и первую и последнюю видимые строки.
     * @param fixtures — Браузерная страница техника.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки текущего теста: тайм-аут.
     */
    configurationListScrollPage: async ({ page }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const scrollPage = new ConfigurationListScrollPage(page);
      await scrollPage.prepareCase();
      await use(scrollPage);
    },
  },
);
