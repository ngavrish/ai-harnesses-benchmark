import { MapCopyPasteOtherProfilePage } from '../pages/MapCopyPasteOtherProfilePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { MAP_COPY_PASTE_OTHER_PROFILE } from './mapCopyPasteOtherProfile.w6.js';

/**
 * Фикстура кейса AA-900736-001: вход техником A, черновые копии профилей A и B и страница
 * "ECU Profiles" до теста; закрытие ECU Editor и удаление копий этого прогона после теста.
 */
export const test = defineTest.extend<{ copyPasteProfilePage: MapCopyPasteOtherProfilePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование и редактор бывают медленными.
   */
  copyPasteProfilePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(MAP_COPY_PASTE_OTHER_PROFILE.testTimeoutMs);
    const copyPasteProfilePage = new MapCopyPasteOtherProfilePage(page);
    let prepareError: unknown;
    try {
      await copyPasteProfilePage.prepareCopyPasteCase();
      await use(copyPasteProfilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyPasteProfilePage.cleanUpCopyPasteCase(),
      ]);
    }
  },
});
