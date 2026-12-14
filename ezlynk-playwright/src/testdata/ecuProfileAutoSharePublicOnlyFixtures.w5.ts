import { EcuProfileAutoSharePublicOnlyPage } from '../pages/EcuProfileAutoSharePublicOnlyPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_PUBLIC_ONLY as data } from './ecuProfileAutoSharePublicOnly.w5.js';

/**
 * Фикстура кейса AA-900333-001: вход техником A и собственная public-копия "AAT-REAL pub 5" с включённой автошарой
 * до теста; удаление копии после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  autoSharePublicOnlyPage: EcuProfileAutoSharePublicOnlyPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  autoSharePublicOnlyPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const autoSharePublicOnlyPage = new EcuProfileAutoSharePublicOnlyPage(page);
    let prepareError: unknown;
    try {
      await autoSharePublicOnlyPage.prepareAutoSharePublicOnly();
      await use(autoSharePublicOnlyPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoSharePublicOnlyPage.cleanUpAutoSharePublicOnly(),
      ]);
    }
  },
});
