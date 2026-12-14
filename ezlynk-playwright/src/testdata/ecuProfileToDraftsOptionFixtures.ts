import { EcuProfileToDraftsOptionPage } from '../pages/EcuProfileToDraftsOptionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_OPTION } from './ecuProfileToDraftsOption.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900300-001: вход техником A, OEM-профиль "AA-900300 OEM" из скачанных ECM- и
 * TCM-файлов, свой редактируемый public-профиль "AA-900300 editable" и проверенные записи кейса в
 * папке Cal ID PUBLIC до теста; после теста закрывает дропдаун меню 3dot, удаляет оба профиля и
 * скачанные файлы.
 */
export const test = defineTest.extend<{ toDraftsOptionPage: EcuProfileToDraftsOptionPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя, передача файлов бывает дольше минуты.
   */
  toDraftsOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_TO_DRAFTS_OPTION.testTimeoutMs);
    ECU_PROFILE_TO_DRAFTS_OPTION.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const toDraftsOptionPage = new EcuProfileToDraftsOptionPage(page);
    let prepareError: unknown;
    try {
      await toDraftsOptionPage.prepareToDraftsCase();
      await use(toDraftsOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => toDraftsOptionPage.closeMenus(),
        () => toDraftsOptionPage.deleteOemProfiles(),
        () => toDraftsOptionPage.deleteEditableProfiles(),
        () => toDraftsOptionPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
