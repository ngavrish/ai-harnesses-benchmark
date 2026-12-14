import { OsVersionDeletePage } from '../pages/OsVersionDeletePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { OS_VERSION_DELETE as data } from './osVersionDelete.w6.js';

/**
 * Фикстура кейса AA-901327-001: Preconditions (тестовая версия ОС) до теста и Cleanup
 * (удаление тестовой версии, если сценарий её не удалил) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ osVersionDeletePage: OsVersionDeletePage }>({
  /**
   * Входит администратором и создаёт тестовую версию ОС; после теста убеждается, что её нет.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  osVersionDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const casePage = new OsVersionDeletePage(page);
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
        () => casePage.cleanCase(),
      ]);
    }
  },
});
