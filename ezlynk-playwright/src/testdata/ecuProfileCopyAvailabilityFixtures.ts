import { EcuProfileCopyAvailabilityPage } from '../pages/EcuProfileCopyAvailabilityPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_AVAILABILITY } from './ecuProfileCopyAvailability.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900304-001: вход техником A, OEM-профиль "AA-900304 OEM" из скачанного ECM-файла
 * и проверенные записи кейса в папках Cal ID DRAFT и PUBLIC до теста; после теста закрывает
 * дропдаун меню 3dot, удаляет OEM-профиль и скачанный файл.
 */
export const test = defineTest.extend<{ copyAvailabilityPage: EcuProfileCopyAvailabilityPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя, передача файлов бывает дольше минуты.
   */
  copyAvailabilityPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPY_AVAILABILITY.testTimeoutMs);
    ECU_PROFILE_COPY_AVAILABILITY.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const copyAvailabilityPage = new EcuProfileCopyAvailabilityPage(page);
    let prepareError: unknown;
    try {
      await copyAvailabilityPage.prepareCopyAvailabilityCase();
      await use(copyAvailabilityPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyAvailabilityPage.closeMenus(),
        () => copyAvailabilityPage.deleteOemProfiles(),
        () => copyAvailabilityPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
