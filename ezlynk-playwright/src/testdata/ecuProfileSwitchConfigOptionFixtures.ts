import { EcuProfileSwitchConfigOptionPage } from '../pages/EcuProfileSwitchConfigOptionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SWITCH_CONFIG_OPTION } from './ecuProfileSwitchConfigOption.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900308-001: вход техником A, OEM-профиль "AA-900308 OEM" из скачанного ECM-файла
 * и проверенные записи кейса в папках Cal ID DRAFT и PUBLIC до теста; после теста закрывает дропдаун
 * меню 3dot, удаляет OEM-профиль и скачанный файл.
 */
export const test = defineTest.extend<{
  switchConfigOptionPage: EcuProfileSwitchConfigOptionPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя, передача файлов бывает дольше минуты.
   */
  switchConfigOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SWITCH_CONFIG_OPTION.testTimeoutMs);
    ECU_PROFILE_SWITCH_CONFIG_OPTION.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const switchConfigOptionPage = new EcuProfileSwitchConfigOptionPage(page);
    let prepareError: unknown;
    try {
      await switchConfigOptionPage.prepareSwitchConfigOptionCase();
      await use(switchConfigOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => switchConfigOptionPage.closeMenus(),
        () => switchConfigOptionPage.deleteOemProfiles(),
        () => switchConfigOptionPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
