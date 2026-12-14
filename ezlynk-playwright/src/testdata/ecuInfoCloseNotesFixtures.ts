import { EcuInfoCloseNotesPage } from '../pages/EcuInfoCloseNotesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_POINT_SELECTION } from './threeDimensionalPointSelection.js';

/**
 * Фикстура кейса AA-900740-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor на
 * мапе "Vehicle Speed Limits" с открытыми "Info" и "Notes" до теста; после теста "Info" открывается
 * обратно, ECU Editor закрывается без сохранения, черновой профиль удаляется.
 */
export const test = defineTest.extend<{
  infoCloseNotesPage: EcuInfoCloseNotesPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  infoCloseNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_POINT_SELECTION.testTimeoutMs);
    const infoCloseNotesPage = new EcuInfoCloseNotesPage(page);
    let prepareError: unknown;
    try {
      await infoCloseNotesPage.prepareCase();
      await use(infoCloseNotesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => infoCloseNotesPage.cleanUpCase(),
      ]);
    }
  },
});
