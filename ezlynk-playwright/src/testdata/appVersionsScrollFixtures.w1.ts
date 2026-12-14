import { AppVersionsScrollPage } from '../pages/AppVersionsScrollPage.w1.js';
import { test as defineTest } from '../uiFixtures.w1.js';
import { APP_VERSIONS_SCROLL as data } from './appVersionsScroll.js';

/**
 * Фикстура кейса AA-901312-001: Preconditions до теста. Данные кейс не меняет,
 * поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ appVersionsScrollPage: AppVersionsScrollPage }>({
  /**
   * Входит администратором, открывает вкладку "APPS", выбирает приложение с прокручиваемым
   * списком и фиксирует эталонный порядок версий.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  appVersionsScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const scrollPage = new AppVersionsScrollPage(page);
    await scrollPage.prepareCase();
    await use(scrollPage);
  },
});
