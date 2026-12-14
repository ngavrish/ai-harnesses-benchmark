import { EcuProfileProprietaryPage } from '../pages/EcuProfileProprietaryPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PROPRIETARY } from './ecuProfileProprietary.js';

/**
 * Фикстура кейса AA-900442-001: вход техником A, TCM Extended-конфигурация, скачанные ECM/TCM-файлы
 * и визард на шаге "3. Upload binary files" до теста; закрытие редактора, удаление профиля,
 * конфигурации и скачанных файлов после теста.
 */
export const test = defineTest.extend<{ proprietaryPage: EcuProfileProprietaryPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и открытие редактора бывают дольше минуты.
   */
  proprietaryPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PROPRIETARY.testTimeoutMs);
    const proprietaryPage = new EcuProfileProprietaryPage(page);
    let prepareError: unknown;
    try {
      await proprietaryPage.prepareProprietaryCase();
      await use(proprietaryPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => proprietaryPage.cleanUpProprietaryCase(),
      ]);
    }
  },
});
