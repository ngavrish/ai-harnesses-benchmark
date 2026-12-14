import { FolderShareProfileTreePage } from '../pages/FolderShareProfileTreePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { FOLDER_SHARE_PROFILE_TREE } from './folderShareProfileTree.w6.js';

/**
 * Фикстура кейса AA-900562-001: вход техником A и своя папка с вложенной папкой и профилями (имена с меткой
 * прогона) в корне Cal ID до теста; после теста — закрытие визарда "NEW SHARE" без создания шары и удаление
 * своих данных.
 */
export const test = defineTest.extend<{ folderPage: FolderShareProfileTreePage }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(FOLDER_SHARE_PROFILE_TREE.testTimeoutMs);
    FOLDER_SHARE_PROFILE_TREE.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new FolderShareProfileTreePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareFolderShareTree();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeShareWizard(),
        () => folderPage.deleteCaseData(),
      ]);
    }
  },
});
