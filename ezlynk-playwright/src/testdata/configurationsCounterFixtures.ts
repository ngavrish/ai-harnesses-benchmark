import { ConfigurationsCounterPage } from '../pages/ConfigurationsCounterPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATIONS_COUNTER as data } from './configurationsCounter.js';

/**
 * Фикстура кейса AA-900623-001: до теста (Preconditions) входит техником A, открывает "Configurations",
 * прокручивает таблицу до конца и записывает число строк. Данные не меняются, Cleanup не нужен.
 */
export const test = defineTest.extend<{
  configurationsCounterPage: ConfigurationsCounterPage;
}>({
  /**
   * Готовит страницу "Configurations" с записанным числом строк.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста.
   */
  configurationsCounterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const configurationsCounterPage = new ConfigurationsCounterPage(page);
    await configurationsCounterPage.prepareCase();
    await use(configurationsCounterPage);
  },
});
