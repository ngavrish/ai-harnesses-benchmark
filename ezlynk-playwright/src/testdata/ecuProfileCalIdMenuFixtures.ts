import { EcuProfileCalIdMenuPage } from '../pages/EcuProfileCalIdMenuPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAL_ID_MENU } from './ecuProfileCalIdMenu.js';

/**
 * Фикстура кейса AA-900260-001: вход техником A, вкладка "ECU Profiles" (PUBLIC) с записанной
 * первой папкой Cal ID; после теста закрывает дропдаун меню 3dot, данные стенда не меняются.
 */
export const test = defineTest.extend<{ calIdMenuPage: EcuProfileCalIdMenuPage }>({
  /**
   * Готовит вкладку PUBLIC, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  calIdMenuPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAL_ID_MENU.testTimeoutMs);
    const calIdMenuPage = new EcuProfileCalIdMenuPage(page);
    let prepareError: unknown;
    try {
      await calIdMenuPage.prepareCase();
      await use(calIdMenuPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => calIdMenuPage.closeMenu(),
      ]);
    }
  },
});
