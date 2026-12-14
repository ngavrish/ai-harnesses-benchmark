import { EcuProfileRenamePage } from '../pages/EcuProfileRenamePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RENAME } from './ecuProfileRename.js';

/**
 * Фикстура кейса AA-900485-001: вход техником A, собственный public-профиль кейса в корне Cal ID
 * и корень PUBLIC до теста; возврат исходного имени и удаление профиля после теста.
 */
export const test = defineTest.extend<{ renamePage: EcuProfileRenamePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование, публикация и удаление бывают дольше минуты.
   */
  renamePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RENAME.testTimeoutMs);
    const renamePage = new EcuProfileRenamePage(page);
    let prepareError: unknown;
    try {
      await renamePage.prepareRenameCase();
      await use(renamePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => renamePage.restoreAndDeleteCaseProfile(),
      ]);
    }
  },
});
