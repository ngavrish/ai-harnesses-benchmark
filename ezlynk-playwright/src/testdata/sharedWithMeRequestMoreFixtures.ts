import { SharedWithMeRequestMorePage } from '../pages/SharedWithMeRequestMorePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900873-001: вход техником B, "Sharing To Techs" → "SHARED WITH ME" → запись техника A →
 * экран шары Cal ID F_SUPERDUTY_1112_67LCA (стартовая страница). Cleanup: окно "REQUEST MORE" закрывается
 * без отправки запроса.
 */
export const test = defineTest.extend<{
  sharedWithMeRequestMorePage: SharedWithMeRequestMorePage;
}>({
  /**
   * Готовит экран шары, после теста закрывает окно и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedWithMeRequestMorePage: async ({ page }, use) => {
    const sharedWithMeRequestMorePage = new SharedWithMeRequestMorePage(page);
    let prepareError: unknown;
    try {
      await sharedWithMeRequestMorePage.prepareCase();
      await sharedWithMeRequestMorePage.openSharingToTechs();
      await sharedWithMeRequestMorePage.openSharedWithMeList();
      await sharedWithMeRequestMorePage.openCalIdShareScreen();
      await use(sharedWithMeRequestMorePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sharedWithMeRequestMorePage.closeRequestMoreWindow(),
      ]);
    }
  },
});
