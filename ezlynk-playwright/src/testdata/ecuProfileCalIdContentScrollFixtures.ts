import { EcuProfileCalIdContentScrollPage } from '../pages/EcuProfileCalIdContentScrollPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAL_ID_CONTENT_SCROLL } from './ecuProfileCalIdContentScroll.js';

/**
 * Фикстура кейса AA-900275-001: вход техником A до теста; данные стенда не меняются, очистка не нужна.
 */
export const test = defineTest.extend<{ contentScrollPage: EcuProfileCalIdContentScrollPage }>({
  /**
   * Выполняет вход техником A и передаёт ошибку подготовки после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: догрузка порций на стенде дольше стандартного тайм-аута.
   */
  contentScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAL_ID_CONTENT_SCROLL.testTimeoutMs);
    const contentScrollPage = new EcuProfileCalIdContentScrollPage(page);
    let prepareError: unknown;
    try {
      await contentScrollPage.logIn();
      await use(contentScrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
