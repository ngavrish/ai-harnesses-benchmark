import { EcuProfileMapModesPage } from '../pages/EcuProfileMapModesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MAP_MODES } from './ecuProfileMapModes.js';

/**
 * Фикстура кейса AA-900678-001: вход техником A, draft-профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor и удаление draft-профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ mapModesPage: EcuProfileMapModesPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается трижды, это бывает дольше минуты.
   */
  mapModesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MAP_MODES.testTimeoutMs);
    const mapModesPage = new EcuProfileMapModesPage(page);
    let prepareError: unknown;
    try {
      await mapModesPage.prepareCase();
      await use(mapModesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mapModesPage.cleanUpCase(),
      ]);
    }
  },
});
