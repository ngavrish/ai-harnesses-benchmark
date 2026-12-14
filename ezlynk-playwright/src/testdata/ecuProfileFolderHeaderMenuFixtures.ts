import { EcuProfileFolderHeaderMenuPage } from '../pages/EcuProfileFolderHeaderMenuPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_FOLDER_HEADER_MENU as data } from './ecuProfileFolderHeaderMenu.js';

/**
 * Фикстура кейса AA-900315-001: вход техником A и папки кейса на PUBLIC и DRAFT до теста;
 * закрытие меню 3dot и удаление обеих папок через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ folderPage: EcuProfileFolderHeaderMenuPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте для увеличения таймаута.
   */
  folderPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const folderPage = new EcuProfileFolderHeaderMenuPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareHeaderMenuFolders();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeHeaderMenu(),
        () => folderPage.deletePublicFolder(),
        () => folderPage.deleteDraftFolder(),
      ]);
    }
  },
});
