import { MapCopyPasteOtherMapPage } from '../pages/MapCopyPasteOtherMapPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { MAP_COPY_PASTE_OTHER_MAP } from './mapCopyPasteOtherMap.w5.js';

/**
 * Фикстура кейса AA-900735-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor и удаление чернового профиля этого прогона (вместе со вставкой в мапу B) после теста.
 */
export const test = defineTest.extend<{ copyPastePage: MapCopyPasteOtherMapPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор и список профилей бывают медленными.
   */
  copyPastePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(MAP_COPY_PASTE_OTHER_MAP.testTimeoutMs);
    const copyPastePage = new MapCopyPasteOtherMapPage(page);
    let prepareError: unknown;
    try {
      await copyPastePage.prepareCase();
      await use(copyPastePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyPastePage.cleanUpCase(),
      ]);
    }
  },
});
