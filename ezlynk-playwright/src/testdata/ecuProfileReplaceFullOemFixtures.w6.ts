import { EcuProfileReplaceFullOemPage } from '../pages/EcuProfileReplaceFullOemPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_FULL_OEM } from './ecuProfileReplaceFullOem.w6.js';

/**
 * Фикстура кейса AA-900530-001: вход техником A, скачанные BIN-файлы и свежий public-профиль
 * "AA-900530 source" (с меткой прогона) на вкладке INFO до теста; удаление профилей прогона и файлов после теста.
 */
export const test = defineTest.extend<{ replaceFullOemPage: EcuProfileReplaceFullOemPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: скачивание, публикация и удаление бывают дольше минуты.
   */
  replaceFullOemPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_FULL_OEM.testTimeoutMs);
    const replaceFullOemPage = new EcuProfileReplaceFullOemPage(page);
    let prepareError: unknown;
    try {
      await replaceFullOemPage.prepareReplaceFullOemCase();
      await use(replaceFullOemPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceFullOemPage.cleanUpReplaceFullOemCase(),
      ]);
    }
  },
});
