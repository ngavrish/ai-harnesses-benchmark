import { EcuProfileModuleBadgesPage } from '../pages/EcuProfileModuleBadgesPage.w3.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MODULE_BADGES } from './ecuProfileModuleBadges.w3.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900276-001: вход техником A, скачанный TCM-файл "AAT-REAL ECMTCM 1", public-профиль
 * только с TCM-файлом и открытая папка Cal ID PUBLIC до теста; удаление профиля и файла после теста.
 */
export const test = defineTest.extend<{ moduleBadgesPage: EcuProfileModuleBadgesPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя, передача файлов бывает дольше минуты.
   */
  moduleBadgesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MODULE_BADGES.testTimeoutMs);
    ECU_PROFILE_MODULE_BADGES.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const moduleBadgesPage = new EcuProfileModuleBadgesPage(page);
    let prepareError: unknown;
    try {
      await moduleBadgesPage.prepareModuleBadgesCase();
      await use(moduleBadgesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => moduleBadgesPage.deleteTcmOnlyProfiles(),
        () => moduleBadgesPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
