import { EcuProfileFullOemPage } from '../pages/EcuProfileFullOemPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_FULL_OEM } from './ecuProfileFullOem.w6.js';

/**
 * Фикстура кейса AA-900448-001: вход техником A, скачанные ECM/TCM-файлы и визард на шаге
 * "3. Upload binary files" до теста; закрытие меню 3dot, удаление профиля и скачанных файлов после теста.
 */
export const test = defineTest.extend<{ fullOemPage: EcuProfileFullOemPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление бывают дольше минуты.
   */
  fullOemPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_FULL_OEM.testTimeoutMs);
    const fullOemPage = new EcuProfileFullOemPage(page);
    let prepareError: unknown;
    try {
      await fullOemPage.prepareFullOemCase();
      await use(fullOemPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => fullOemPage.cleanUpFullOemCase(),
      ]);
    }
  },
});
