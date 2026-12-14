import { EcuProfileMoveOptionPage } from '../pages/EcuProfileMoveOptionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MOVE_OPTION } from './ecuProfileMoveOption.js';

/**
 * Фикстура кейса AA-900301-001: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки
 * PUBLIC с public-профилем кейса; после теста закрывает дропдаун меню 3dot, данные стенда не меняются.
 */
export const test = defineTest.extend<{ moveOptionPage: EcuProfileMoveOptionPage }>({
  /**
   * Готовит папку Cal ID, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и списки папки бывают дольше минуты.
   */
  moveOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MOVE_OPTION.testTimeoutMs);
    const moveOptionPage = new EcuProfileMoveOptionPage(page);
    let prepareError: unknown;
    try {
      await moveOptionPage.prepareMoveCase();
      await use(moveOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => moveOptionPage.closeMenus(),
      ]);
    }
  },
});
