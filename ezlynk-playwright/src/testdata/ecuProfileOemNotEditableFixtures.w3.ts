import { EcuProfileOemNotEditablePage } from '../pages/EcuProfileOemNotEditablePage.w3.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OEM_NOT_EDITABLE } from './ecuProfileOemNotEditable.w3.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900277-001: вход техником A, скачанные ECM- и TCM-файлы "AAT-REAL ECMTCM 1",
 * OEM-профиль с обоими файлами и открытая папка Cal ID PUBLIC до теста; удаление профиля и файлов после теста.
 */
export const test = defineTest.extend<{ oemNotEditablePage: EcuProfileOemNotEditablePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя, передача файлов бывает дольше минуты.
   */
  oemNotEditablePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OEM_NOT_EDITABLE.testTimeoutMs);
    ECU_PROFILE_OEM_NOT_EDITABLE.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const oemNotEditablePage = new EcuProfileOemNotEditablePage(page);
    let prepareError: unknown;
    try {
      await oemNotEditablePage.prepareOemNotEditableCase();
      await use(oemNotEditablePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => oemNotEditablePage.deleteOemProfiles(),
        () => oemNotEditablePage.deleteDownloadedFiles(),
      ]);
    }
  },
});
