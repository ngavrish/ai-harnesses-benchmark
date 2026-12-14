import { AlreadySharedUnshareButtonPage } from '../pages/AlreadySharedUnshareButtonPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { ALREADY_SHARED_UNSHARE_BUTTON as data } from './alreadySharedUnshareButton.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстуры кейса AA-900883-001: техник A на записи техника B вкладки "SHARED BY ME".
 * Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{
  alreadySharedUnshareButtonPage: AlreadySharedUnshareButtonPage;
}>({
  /**
   * Выполняет Preconditions техника A и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой записью техника B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  alreadySharedUnshareButtonPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const ownerPage = new AlreadySharedUnshareButtonPage(page);
    let prepareError: unknown;
    try {
      await ownerPage.prepareOwner();
      await use(ownerPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
