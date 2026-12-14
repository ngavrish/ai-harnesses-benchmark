import { CcpaRepeatSubmitPage } from '../pages/CcpaRepeatSubmitPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { CCPA_REPEAT_SUBMIT as data } from './ccpaRepeatSubmit.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901127-001: вход сотрудником поддержки, первая заявка CCPA и снова открытая форма
 * до теста; закрытие вкладок формы после теста (заявки через интерфейс не удаляются).
 */
export const test = defineTest.extend<{ ccpaRepeatSubmitPage: CcpaRepeatSubmitPage }>({
  /**
   * Готовит форму CCPA после первой заявки и после теста закрывает вкладки формы.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для тайм-аута кейса.
   */
  ccpaRepeatSubmitPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const ccpaPage = new CcpaRepeatSubmitPage(page);
    let prepareError: unknown;
    try {
      await ccpaPage.prepareCase();
      await use(ccpaPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => ccpaPage.closeFormTabs(),
      ]);
    }
  },
});
