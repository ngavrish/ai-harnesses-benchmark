import { EcuProfilePublishFoldersPage } from '../pages/EcuProfilePublishFoldersPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLISH_FOLDERS } from './ecuProfilePublishFolders.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900468-001: вход техником A, draft-копия профиля и её вкладка INFO до теста;
 * закрытие визарда публикации без публикации и удаление копии после теста.
 */
export const test = defineTest.extend<{ publishFoldersPage: EcuProfilePublishFoldersPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  publishFoldersPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLISH_FOLDERS.testTimeoutMs);
    ECU_PROFILE_PUBLISH_FOLDERS.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const publishFoldersPage = new EcuProfilePublishFoldersPage(page);
    let prepareError: unknown;
    try {
      await publishFoldersPage.preparePublishFoldersCase();
      await use(publishFoldersPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publishFoldersPage.closePublishWizard(),
        () => publishFoldersPage.deleteDraftCopies(),
      ]);
    }
  },
});
