import { ProfileFolderDeleteWarningPage } from '../pages/ProfileFolderDeleteWarningPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900557-001: вход техником A и одноразовая папка "AA-900557" (с меткой прогона)
 * в корне Cal ID до теста; после теста — закрытие окна-предупреждения и страховочное удаление своей папки,
 * если сценарий не дошёл до удаления.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderDeleteWarningPage }>({
  /**
   * Готовит папку кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderDeleteWarningPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareWarningFolder();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeWarningModalIfOpen(),
        () => folderPage.deleteOwnFolders(),
      ]);
    }
  },
});
