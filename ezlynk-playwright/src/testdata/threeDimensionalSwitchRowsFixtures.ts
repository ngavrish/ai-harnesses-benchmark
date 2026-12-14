import { ThreeDimensionalSwitchRowsPage } from '../pages/ThreeDimensionalSwitchRowsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_POINT_SELECTION } from './threeDimensionalPointSelection.js';

/**
 * Фикстура кейса AA-900732-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * возврат исходного расположения строк и столбцов, закрытие ECU Editor и удаление чернового профиля
 * этого прогона после теста.
 */
export const test = defineTest.extend<{
  switchRowsPage: ThreeDimensionalSwitchRowsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  switchRowsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_POINT_SELECTION.testTimeoutMs);
    const switchRowsPage = new ThreeDimensionalSwitchRowsPage(page);
    let prepareError: unknown;
    try {
      await switchRowsPage.prepareCase();
      await use(switchRowsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => switchRowsPage.cleanUpCase(),
      ]);
    }
  },
});
