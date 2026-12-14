import { OsIncrementalUpdatePage } from '../pages/OsIncrementalUpdatePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { OS_INCREMENTAL_UPDATE as data } from './osIncrementalUpdate.w6.js';

/**
 * Фикстура кейса AA-901326-001: Preconditions (тестовая версия ОС) до теста и Cleanup
 * (удаление тестовой версии вместе с incremental update) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ osIncrementalUpdatePage: OsIncrementalUpdatePage }>({
  /**
   * Входит администратором, создаёт тестовую версию ОС и фиксирует исходное значение
   * "Incremental updates"; после теста удаляет тестовую версию.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  osIncrementalUpdatePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const casePage = new OsIncrementalUpdatePage(page);
    let prepareError: unknown;
    try {
      await casePage.prepareCase();
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.removeTestVersion(),
      ]);
    }
  },
});
