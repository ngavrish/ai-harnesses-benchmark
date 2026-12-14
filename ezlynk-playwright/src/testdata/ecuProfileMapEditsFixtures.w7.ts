import { EcuProfileMapEditsPage } from '../pages/EcuProfileMapEditsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MAP_EDITS } from './ecuProfileMapEdits.w7.js';

/**
 * Фикстура кейса AA-900759-001: вход техником A, собственный draft-профиль и страница
 * "ECU Profiles" до теста; закрытие ECU Editor и удаление draft-профиля этого прогона по id после теста.
 */
export const test = defineTest.extend<{ mapEditsPage: EcuProfileMapEditsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается трижды, это бывает дольше нескольких минут.
   */
  mapEditsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MAP_EDITS.testTimeoutMs);
    const mapEditsPage = new EcuProfileMapEditsPage(page);
    let prepareError: unknown;
    try {
      await mapEditsPage.prepareCase();
      await use(mapEditsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mapEditsPage.cleanUpCase(),
      ]);
    }
  },
});
