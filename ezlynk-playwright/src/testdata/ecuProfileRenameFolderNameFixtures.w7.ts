import { EcuProfileRenameFolderNamePage } from '../pages/EcuProfileRenameFolderNamePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RENAME_FOLDER_NAME } from './ecuProfileRenameFolderName.w7.js';

/**
 * Фикстура кейса AA-900487-001: вход техником A, собственные папка и public-профиль в корне Cal ID
 * до теста; возврат исходного имени профиля и удаление профиля и папки после теста.
 */
export const test = defineTest.extend<{ renameFolderNamePage: EcuProfileRenameFolderNamePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование, публикация и удаление бывают дольше минуты.
   */
  renameFolderNamePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RENAME_FOLDER_NAME.testTimeoutMs);
    const renameFolderNamePage = new EcuProfileRenameFolderNamePage(page);
    let prepareError: unknown;
    try {
      await renameFolderNamePage.prepareFolderNameCase();
      await use(renameFolderNamePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => renameFolderNamePage.restoreAndDeleteOwnData(),
      ]);
    }
  },
});
