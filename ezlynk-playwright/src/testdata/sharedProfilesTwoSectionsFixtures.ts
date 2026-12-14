import { SharedProfilesTwoSectionsPage } from '../pages/SharedProfilesTwoSectionsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_PROFILES_TWO_SECTIONS as data } from './sharedProfilesTwoSections.js';

/**
 * Фикстуры кейса AA-900869-001: техник A на записи техника B вкладки "SHARED BY ME".
 * Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{
  sharedProfilesTwoSectionsPage: SharedProfilesTwoSectionsPage;
}>({
  /**
   * Выполняет Preconditions техника A и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой записью техника B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedProfilesTwoSectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const ownerPage = new SharedProfilesTwoSectionsPage(page);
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
