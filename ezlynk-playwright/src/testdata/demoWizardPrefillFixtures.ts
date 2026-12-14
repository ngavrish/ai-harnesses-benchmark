import { DemoWizardPrefillPage } from '../pages/DemoWizardPrefillPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_WIZARD_PREFILL } from './demoWizardPrefill.js';

/**
 * Фикстура кейса AA-900269-001: вход техником A, вкладка PUBLIC с записанной первой папкой Cal ID;
 * после теста закрывает demo-визард крестиком без создания профиля и открытый дропдаун 3dot.
 */
export const test = defineTest.extend<{ demoWizardPrefillPage: DemoWizardPrefillPage }>({
  /**
   * Готовит вкладку PUBLIC, после теста закрывает визард и дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  demoWizardPrefillPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(DEMO_WIZARD_PREFILL.testTimeoutMs);
    const demoWizardPrefillPage = new DemoWizardPrefillPage(page);
    let prepareError: unknown;
    try {
      await demoWizardPrefillPage.prepareCase();
      await use(demoWizardPrefillPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoWizardPrefillPage.closeWizard(),
        () => demoWizardPrefillPage.closeMenu(),
      ]);
    }
  },
});
