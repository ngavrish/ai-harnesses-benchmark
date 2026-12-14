import { EcuProfileFolderShareOptionPage } from '../pages/EcuProfileFolderShareOptionPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_FOLDER_SHARE_OPTION as data } from './ecuProfileFolderShareOption.js';

/**
 * Фикстура кейса AA-900312-001: вход техником A и папки кейса на PUBLIC и DRAFT до теста;
 * закрытие меню 3dot и удаление обеих папок после теста.
 */
export const test = defineTest.extend<{ folderPage: EcuProfileFolderShareOptionPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте для увеличения таймаута.
   */
  folderPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const folderPage = new EcuProfileFolderShareOptionPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareShareOptionFolders();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeFolderMenu(),
        () => folderPage.deleteShareOptionFolders(),
      ]);
    }
  },
});
