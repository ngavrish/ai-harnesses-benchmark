import { EcuProfileCalIdScrollPage } from '../pages/EcuProfileCalIdScrollPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAL_ID_SCROLL } from './ecuProfileCalIdScroll.js';

/**
 * Фикстура кейса AA-900256-001: вход техником A, стартовая страница "ECU Profiles" (PUBLIC)
 * с первой порцией папок Cal ID до теста; данные стенда не меняются,
 * очистка не нужна.
 */
export const test = defineTest.extend<{ calIdScrollPage: EcuProfileCalIdScrollPage }>({
  /**
   * Готовит вкладку PUBLIC с первой порцией папок Cal ID и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  calIdScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAL_ID_SCROLL.testTimeoutMs);
    const calIdScrollPage = new EcuProfileCalIdScrollPage(page);
    let prepareError: unknown;
    try {
      await calIdScrollPage.prepareCase();
      await use(calIdScrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
