import { EcuProfileConfigListsPage } from '../pages/EcuProfileConfigListsPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CONFIG_LISTS } from './ecuProfileConfigLists.w8.js';

/**
 * Фикстура кейса AA-900425-001: вход техником A, скачанные BIN-файлы и пять визардов A–E в отдельных вкладках
 * на шаге "3. Upload binary files" до теста; закрытие визардов и вкладок и удаление скачанных файлов после теста.
 */
export const test = defineTest.extend<{ configListsPage: EcuProfileConfigListsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов на стенде бывает дольше минуты.
   */
  configListsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CONFIG_LISTS.testTimeoutMs);
    const configListsPage = new EcuProfileConfigListsPage(page);
    let prepareError: unknown;
    try {
      await configListsPage.prepareConfigListsCase();
      await use(configListsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configListsPage.cleanUpConfigListsCase(),
      ]);
    }
  },
});
