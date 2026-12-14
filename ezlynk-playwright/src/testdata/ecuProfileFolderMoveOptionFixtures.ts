import { EcuProfileFolderMoveOptionPage } from '../pages/EcuProfileFolderMoveOptionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_FOLDER_MOVE_OPTION as data } from './ecuProfileFolderMoveOption.js';

/**
 * Фикстура кейса AA-900309-001: вход техником A и папки кейса на PUBLIC и DRAFT до теста;
 * закрытие меню 3dot и удаление обеих папок после теста.
 */
export const test = defineTest.extend<{ folderPage: EcuProfileFolderMoveOptionPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте для увеличения таймаута.
   */
  folderPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const folderPage = new EcuProfileFolderMoveOptionPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareMoveOptionFolders();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeFolderMenu(),
        () => folderPage.deletePublicFolder(),
        () => folderPage.deleteDraftFolder(),
      ]);
    }
  },
});
