import { EcuNotesCloseInfoPage } from '../pages/EcuNotesCloseInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_POINT_SELECTION } from './threeDimensionalPointSelection.js';

/**
 * Фикстура кейса AA-900742-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor на
 * мапе "Vehicle Speed Limits" с открытыми "Info" и "Notes" до теста; после теста "Notes" открывается
 * обратно, ECU Editor закрывается без сохранения, черновой профиль удаляется.
 */
export const test = defineTest.extend<{
  notesCloseInfoPage: EcuNotesCloseInfoPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  notesCloseInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_POINT_SELECTION.testTimeoutMs);
    const notesCloseInfoPage = new EcuNotesCloseInfoPage(page);
    let prepareError: unknown;
    try {
      await notesCloseInfoPage.prepareCase();
      await use(notesCloseInfoPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => notesCloseInfoPage.cleanUpCase(),
      ]);
    }
  },
});
