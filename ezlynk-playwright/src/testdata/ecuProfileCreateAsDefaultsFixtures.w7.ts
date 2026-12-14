import { EcuProfileCreateAsDefaultsPage } from '../pages/EcuProfileCreateAsDefaultsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CREATE_AS_DEFAULTS } from './ecuProfileCreateAsDefaults.w7.js';

/**
 * Фикстура кейса AA-900419-001: вход техником A, скачанный ECM-файл и визард на шаге "5. Add details"
 * до теста; закрытие визарда без создания профиля и удаление файла после теста.
 */
export const test = defineTest.extend<{ createAsDefaultsPage: EcuProfileCreateAsDefaultsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  createAsDefaultsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CREATE_AS_DEFAULTS.testTimeoutMs);
    const createAsDefaultsPage = new EcuProfileCreateAsDefaultsPage(page);
    let prepareError: unknown;
    try {
      await createAsDefaultsPage.prepareCreateAsDefaultsCase();
      await use(createAsDefaultsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => createAsDefaultsPage.cleanUpCreateAsDefaultsCase(),
      ]);
    }
  },
});
