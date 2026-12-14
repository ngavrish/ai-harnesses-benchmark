import { EcuProfileMoveModalPage } from '../pages/EcuProfileMoveModalPage.w4.js';
import { test as defineTest } from '../uiFixtures.w4.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900474-001: вход техником A и вкладка INFO профиля "AAT-REAL pub 3" до теста;
 * закрытие окна "MOVE 1 ITEM TO" без перемещения после теста.
 */
export const test = defineTest.extend<{ moveModalPage: EcuProfileMoveModalPage }>({
  /**
   * Готовит вкладку INFO профиля кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  moveModalPage: async ({ page }, use) => {
    const moveModalPage = new EcuProfileMoveModalPage(page);
    let prepareError: unknown;
    try {
      await moveModalPage.prepareMoveModalCase();
      await use(moveModalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => moveModalPage.closeMoveModalIfOpen(),
      ]);
    }
  },
});
