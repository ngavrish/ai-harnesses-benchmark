import { EcuProfileShareOptionPage } from '../pages/EcuProfileShareOptionPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DELETE_OPTION as caseProfiles } from './ecuProfileDeleteOption.w8.js';

/**
 * Фикстура кейса AA-900306-001: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки
 * PUBLIC с профилями кейса; после теста закрывает дропдаун меню 3dot, данные стенда не меняются.
 */
export const test = defineTest.extend<{ shareOptionPage: EcuProfileShareOptionPage }>({
  /**
   * Готовит папку Cal ID, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и списки папки бывают дольше минуты.
   */
  shareOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(caseProfiles.testTimeoutMs);
    const shareOptionPage = new EcuProfileShareOptionPage(page);
    let prepareError: unknown;
    try {
      await shareOptionPage.prepareDeleteCase();
      await use(shareOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => shareOptionPage.closeMenus(),
      ]);
    }
  },
});
