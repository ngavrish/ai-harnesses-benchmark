import { EcuProfileAllMapsPage } from '../pages/EcuProfileAllMapsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ALL_MAPS } from './ecuProfileAllMaps.js';

/**
 * Фикстура кейса AA-900683-001: вход техником A, собственный draft-профиль и страница "ECU Profiles"
 * до теста; закрытие ECU Editor без сохранения и удаление draft-профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ allMapsPage: EcuProfileAllMapsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  allMapsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_ALL_MAPS.testTimeoutMs);
    const allMapsPage = new EcuProfileAllMapsPage(page);
    let prepareError: unknown;
    try {
      await allMapsPage.prepareCase();
      await use(allMapsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => allMapsPage.cleanUpCase(),
      ]);
    }
  },
});
