import { EcuMapNotesInputPage } from '../pages/EcuMapNotesInputPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_MAP_INFO_UNITS } from './ecuMapInfoUnits.w7.js';

/**
 * Фикстура кейса AA-900741-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor на
 * мапе "Vehicle Speed Limits" до теста; после теста текст заметки удаляется, ECU Editor закрывается,
 * черновой профиль удаляется.
 */
export const test = defineTest.extend<{
  notesInputPage: EcuMapNotesInputPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  notesInputPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_MAP_INFO_UNITS.testTimeoutMs);
    const notesInputPage = new EcuMapNotesInputPage(page);
    let prepareError: unknown;
    try {
      await notesInputPage.prepareCase();
      await use(notesInputPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => notesInputPage.cleanUpCase(),
      ]);
    }
  },
});
