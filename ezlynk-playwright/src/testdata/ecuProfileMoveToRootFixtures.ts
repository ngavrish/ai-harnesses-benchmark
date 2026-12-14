import { EcuProfileMoveToRootPage } from '../pages/EcuProfileMoveToRootPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MOVE_TO_ROOT } from './ecuProfileMoveToRoot.js';

/**
 * Фикстура кейса AA-900475-001: вход техником A и профиль "AAT-REAL pub 3" в подпапке до теста;
 * возврат профиля в подпапку "AAT-REAL Folder with content" после теста.
 */
export const test = defineTest.extend<{ moveToRootPage: EcuProfileMoveToRootPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: перемещения на стенде бывают дольше минуты.
   */
  moveToRootPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MOVE_TO_ROOT.testTimeoutMs);
    const moveToRootPage = new EcuProfileMoveToRootPage(page);
    let prepareError: unknown;
    try {
      await moveToRootPage.prepareMoveToRootCase();
      await use(moveToRootPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => moveToRootPage.restoreProfileToSubfolder(),
      ]);
    }
  },
});
