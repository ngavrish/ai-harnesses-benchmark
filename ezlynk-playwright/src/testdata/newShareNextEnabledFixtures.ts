import { NewShareNextEnabledPage } from '../pages/NewShareNextEnabledPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900851-001: вход техником A и стартовая вкладка "SHARED BY ME" страницы
 * "Sharing To Techs". Cleanup: визард "NEW SHARE", если он остался открытым, закрывается
 * кнопкой Cancel с подтверждением "CANCEL SHARING" без создания шары.
 */
export const test = defineTest.extend<{ newShareNextEnabledPage: NewShareNextEnabledPage }>({
  /**
   * Готовит вкладку "SHARED BY ME", выполняет тест и закрывает визард "NEW SHARE".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  newShareNextEnabledPage: async ({ page }, use) => {
    const newShareNextEnabledPage = new NewShareNextEnabledPage(page);
    let prepareError: unknown;
    try {
      await newShareNextEnabledPage.prepareSharedByMe();
      await use(newShareNextEnabledPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => newShareNextEnabledPage.closeNewShareWizard(),
      ]);
    }
  },
});
