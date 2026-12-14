import { EcuProfileConfigSelectPage } from '../pages/EcuProfileConfigSelectPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CONFIG_SELECT } from './ecuProfileConfigSelect.js';

/**
 * Фикстура кейса AA-900427-001: вход техником A, своя Custom ECM-конфигурация и визард "Add ECU Profile"
 * на шаге "4. Select configuration" до теста; закрытие визарда без создания профиля, удаление скачанного
 * файла и своей конфигурации после теста.
 */
export const test = defineTest.extend<{ configSelectPage: EcuProfileConfigSelectPage }>({
  /**
   * Готовит шаг "4. Select configuration" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора.
   */
  configSelectPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CONFIG_SELECT.testTimeoutMs);
    const configSelectPage = new EcuProfileConfigSelectPage(page, testInfo.repeatEachIndex);
    let prepareError: unknown;
    try {
      await configSelectPage.prepareConfigSelectCase();
      await use(configSelectPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configSelectPage.cleanUpConfigSelectCase(),
      ]);
    }
  },
});
