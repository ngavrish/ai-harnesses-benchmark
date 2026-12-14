import { EcuProfileDeleteOptionPage } from '../pages/EcuProfileDeleteOptionPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DELETE_OPTION } from './ecuProfileDeleteOption.w8.js';

/**
 * Фикстура кейса AA-900302-001: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки
 * PUBLIC с профилями кейса; после теста закрывает дропдаун меню 3dot, данные стенда не меняются.
 */
export const test = defineTest.extend<{ deleteOptionPage: EcuProfileDeleteOptionPage }>({
  /**
   * Готовит папку Cal ID, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и списки папки бывают дольше минуты.
   */
  deleteOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DELETE_OPTION.testTimeoutMs);
    const deleteOptionPage = new EcuProfileDeleteOptionPage(page);
    let prepareError: unknown;
    try {
      await deleteOptionPage.prepareDeleteCase();
      await use(deleteOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => deleteOptionPage.closeMenus(),
      ]);
    }
  },
});
