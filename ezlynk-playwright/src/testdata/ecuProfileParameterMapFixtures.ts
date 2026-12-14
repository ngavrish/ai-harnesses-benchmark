import { EcuProfileParameterMapPage } from '../pages/EcuProfileParameterMapPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PARAMETER_MAP } from './ecuProfileParameterMap.js';

/**
 * Фикстура кейса AA-900710-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor без сохранения изменений и удаление чернового профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ parameterMapPage: EcuProfileParameterMapPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  parameterMapPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PARAMETER_MAP.testTimeoutMs);
    const parameterMapPage = new EcuProfileParameterMapPage(page);
    let prepareError: unknown;
    try {
      await parameterMapPage.prepareCase();
      await use(parameterMapPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => parameterMapPage.cleanUpCase(),
      ]);
    }
  },
});
