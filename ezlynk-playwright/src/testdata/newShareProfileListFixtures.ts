import { NewShareProfileListPage } from '../pages/NewShareProfileListPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_SHARE_PROFILE_LIST as data } from './newShareProfileList.js';

/**
 * Фикстура кейса AA-900853-001: вход техником A, собственная public-копия кейса с меткой прогона в
 * Cal ID F_SUPERDUTY_1112_67LCA и стартовая вкладка "SHARED BY ME".
 * Cleanup: визард "NEW SHARE" закрывается без создания шары (Escape или Cancel → "CANCEL SHARING"
 * → Yes), затем удаляется копия кейса этого прогона.
 */
export const test = defineTest.extend<{ newShareProfileListPage: NewShareProfileListPage }>({
  /**
   * Готовит вкладку "SHARED BY ME" и копию кейса, выполняет тест, закрывает визард и удаляет копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  newShareProfileListPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const newShareProfileListPage = new NewShareProfileListPage(page);
    let prepareError: unknown;
    try {
      await newShareProfileListPage.prepareProfileList();
      await use(newShareProfileListPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => newShareProfileListPage.closeNewShareWizard(),
        () => newShareProfileListPage.deleteCaseCopy(),
      ]);
    }
  },
});
