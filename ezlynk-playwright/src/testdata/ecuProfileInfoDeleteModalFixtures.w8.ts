import { EcuProfileInfoDeleteModalPage } from '../pages/EcuProfileInfoDeleteModalPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_INFO_DELETE_MODAL } from './ecuProfileInfoDeleteModal.w8.js';

/**
 * Фикстура кейса AA-900540-001: вход техником A и открытая вкладка "INFO" "AAT-REAL pub 5" до теста;
 * после теста закрывает окно удаления кнопкой "Cancel" без подтверждения. Данные стенда не меняются.
 */
export const test = defineTest.extend<{ infoDeleteModalPage: EcuProfileInfoDeleteModalPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и вкладка "INFO" бывают дольше минуты.
   */
  infoDeleteModalPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_INFO_DELETE_MODAL.testTimeoutMs);
    const infoDeleteModalPage = new EcuProfileInfoDeleteModalPage(page);
    let prepareError: unknown;
    try {
      await infoDeleteModalPage.prepareInfoDeleteCase();
      await use(infoDeleteModalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => infoDeleteModalPage.closeDeleteModal(),
      ]);
    }
  },
});
