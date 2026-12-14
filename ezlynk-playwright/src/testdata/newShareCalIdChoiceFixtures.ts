import { NewShareCalIdChoicePage } from '../pages/NewShareCalIdChoicePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_SHARE_CAL_ID_CHOICE as data } from './newShareCalIdChoice.js';

/**
 * Фикстура кейса AA-900852-001: вход техником A, Cal ID кейса доступны для шаринга технику B
 * (при необходимости — public-копиями кейса) и стартовая вкладка "SHARED BY ME".
 * Cleanup: визард "NEW SHARE" закрывается без создания шары (Escape или Cancel → "CANCEL SHARING"
 * → Yes), затем удаляются копии кейса этого варианта.
 */
export const test = defineTest.extend<{ newShareCalIdChoicePage: NewShareCalIdChoicePage }>({
  /**
   * Готовит вкладку "SHARED BY ME", выполняет тест, закрывает визард и удаляет копии кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  newShareCalIdChoicePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const newShareCalIdChoicePage = new NewShareCalIdChoicePage(page);
    let prepareError: unknown;
    try {
      await newShareCalIdChoicePage.prepareCalIdChoice();
      await use(newShareCalIdChoicePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => newShareCalIdChoicePage.closeNewShareWizard(),
        () => newShareCalIdChoicePage.deleteCaseCopies(),
      ]);
    }
  },
});
