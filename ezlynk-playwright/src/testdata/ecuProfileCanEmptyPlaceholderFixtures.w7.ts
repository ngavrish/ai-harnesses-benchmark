import { EcuProfileCanEmptyPlaceholderPage } from '../pages/EcuProfileCanEmptyPlaceholderPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_EMPTY_PLACEHOLDER as data } from './ecuProfileCanEmptyPlaceholder.w7.js';

/**
 * Фикстура кейса AA-900371-001: вход техником A и публичная копия профиля без CAN-команд (вкладка INFO)
 * до теста; удаление копии после теста.
 */
export const test = defineTest.extend<{
  canEmptyPlaceholderPage: EcuProfileCanEmptyPlaceholderPage;
}>({
  /**
   * Готовит вкладку INFO копии и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: стенд медленный, тайм-аут увеличен.
   */
  canEmptyPlaceholderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const emptyPlaceholderPage = new EcuProfileCanEmptyPlaceholderPage(page);
    let prepareError: unknown;
    try {
      await emptyPlaceholderPage.prepareCanEmptyPlaceholderCase();
      await use(emptyPlaceholderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => emptyPlaceholderPage.deleteEmptyProfile(),
      ]);
    }
  },
});
