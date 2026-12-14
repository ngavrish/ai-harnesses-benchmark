import { EcuProfileRenameOptionPage } from '../pages/EcuProfileRenameOptionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DELETE_OPTION as caseProfiles } from './ecuProfileDeleteOption.js';

/**
 * Фикстура кейса AA-900303-001: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки
 * PUBLIC с профилями кейса; после теста закрывает дропдаун меню 3dot, данные стенда не меняются.
 */
export const test = defineTest.extend<{ renameOptionPage: EcuProfileRenameOptionPage }>({
  /**
   * Готовит папку Cal ID, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и списки папки бывают дольше минуты.
   */
  renameOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(caseProfiles.testTimeoutMs);
    const renameOptionPage = new EcuProfileRenameOptionPage(page);
    let prepareError: unknown;
    try {
      await renameOptionPage.prepareDeleteCase();
      await use(renameOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => renameOptionPage.closeMenus(),
      ]);
    }
  },
});
