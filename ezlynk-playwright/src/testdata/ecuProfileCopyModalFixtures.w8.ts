import { EcuProfileCopyModalPage } from '../pages/EcuProfileCopyModalPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_MODAL } from './ecuProfileCopyModal.w8.js';

/**
 * Фикстура кейса AA-900477-001: вход техником A, public OEM-профиль "AA-900477 OEM" с меткой прогона и
 * папка Cal ID вкладки PUBLIC с ним и "AAT-REAL ECMTCM 1" до теста; после теста закрывает окно
 * "Create a copy" без создания копии, удаляет OEM-профиль и скачанный файл.
 */
export const test = defineTest.extend<{ copyModalPage: EcuProfileCopyModalPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов, создание и удаление профиля бывают дольше минуты.
   */
  copyModalPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPY_MODAL.testTimeoutMs);
    const copyModalPage = new EcuProfileCopyModalPage(page);
    let prepareError: unknown;
    try {
      await copyModalPage.prepareCopyModalCase();
      await use(copyModalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyModalPage.cleanUpCopyModalCase(),
      ]);
    }
  },
});
