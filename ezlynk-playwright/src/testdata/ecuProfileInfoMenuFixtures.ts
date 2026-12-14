import { EcuProfileInfoMenuPage } from '../pages/EcuProfileInfoMenuPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_INFO_MENU } from './ecuProfileInfoMenu.js';

/**
 * Фикстура кейса AA-900332-001: вход техником A, записанные наборы опций меню 3dot трёх профилей в
 * папках Cal ID PUBLIC и DRAFT и открытая вкладка "INFO" "AAT-REAL ECMTCM 1" до теста; после теста
 * закрывает дропдаун меню 3dot. Данные стенда не меняются.
 */
export const test = defineTest.extend<{
  infoMenuPage: EcuProfileInfoMenuPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и три вкладки "INFO" бывают дольше минуты каждое.
   */
  infoMenuPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_INFO_MENU.testTimeoutMs);
    const infoMenuPage = new EcuProfileInfoMenuPage(page);
    let prepareError: unknown;
    try {
      await infoMenuPage.prepareInfoMenuCase();
      await use(infoMenuPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => infoMenuPage.closeMenus(),
      ]);
    }
  },
});
