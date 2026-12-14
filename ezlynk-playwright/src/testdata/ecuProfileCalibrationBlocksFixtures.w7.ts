import { EcuProfileCalibrationBlocksPage } from '../pages/EcuProfileCalibrationBlocksPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CALIBRATION_BLOCKS } from './ecuProfileCalibrationBlocks.w7.js';

/**
 * Фикстура кейса AA-900345-001: вход техником A, записанные имена и скачанные файлы "AAT-REAL ECMTCM 1",
 * профили "AA-900345 TCM only" и "AA-900345 OEM" до теста; удаление профилей и скачанных файлов после теста.
 */
export const test = defineTest.extend<{ calibrationBlocksPage: EcuProfileCalibrationBlocksPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление бывают дольше минуты.
   */
  calibrationBlocksPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CALIBRATION_BLOCKS.testTimeoutMs);
    const calibrationBlocksPage = new EcuProfileCalibrationBlocksPage(page);
    let prepareError: unknown;
    try {
      await calibrationBlocksPage.prepareCalibrationBlocksCase();
      await use(calibrationBlocksPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => calibrationBlocksPage.cleanUpCalibrationBlocksCase(),
      ]);
    }
  },
});
