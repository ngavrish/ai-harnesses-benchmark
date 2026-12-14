import { VehicleSharingParamsPage } from '../pages/VehicleSharingParamsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { VEHICLE_SHARING_PARAMS as data } from './vehicleSharingParams.js';

/**
 * Фикстура кейса AA-901215-001: Preconditions до теста и Cleanup (удаление скачанного файла,
 * закрытие контекста мобильного запроса) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ vehicleSharingParamsPage: VehicleSharingParamsPage }>({
  /**
   * Открывает "Vehicle Sharing Configuration" администратором; после теста удаляет скачанный файл.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  vehicleSharingParamsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sharingPage = new VehicleSharingParamsPage(page);
    let prepareError: unknown;
    try {
      await sharingPage.prepareCase();
      await use(sharingPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sharingPage.deleteDownloadedFiles(),
        () => sharingPage.disposeMobileSession(),
      ]);
    }
  },
});
