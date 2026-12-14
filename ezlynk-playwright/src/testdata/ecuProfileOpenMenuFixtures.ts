import { EcuProfileOpenMenuPage } from '../pages/EcuProfileOpenMenuPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OPEN_MENU } from './ecuProfileOpenMenu.js';

/**
 * Фикстура кейса AA-900264-001: вход техником A и пустой ECU Editor;
 * после теста закрывает дропдаун "Open ECU Profile", данные стенда не меняются.
 */
export const test = defineTest.extend<{ openMenuPage: EcuProfileOpenMenuPage }>({
  /**
   * Готовит пустой ECU Editor, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и загрузка редактора ждут до 300 с.
   */
  openMenuPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OPEN_MENU.testTimeoutMs);
    const openMenuPage = new EcuProfileOpenMenuPage(page);
    let prepareError: unknown;
    try {
      await openMenuPage.prepareCase();
      await use(openMenuPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => openMenuPage.closeMenu(),
      ]);
    }
  },
});
