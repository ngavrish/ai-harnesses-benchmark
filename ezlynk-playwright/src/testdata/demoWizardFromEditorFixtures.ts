import { DemoWizardFromEditorPage } from '../pages/DemoWizardFromEditorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_WIZARD_FROM_EDITOR } from './demoWizardFromEditor.js';

/**
 * Фикстура кейса AA-900267-001: вход техником A, пустой ECU Editor с открытым дропдауном
 * "Open ECU Profile"; после теста закрывает визард demo-профиля крестиком без создания профиля.
 */
export const test = defineTest.extend<{ demoWizardPage: DemoWizardFromEditorPage }>({
  /**
   * Готовит открытый дропдаун, после теста закрывает визард или дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и загрузка редактора ждут до 300 с.
   */
  demoWizardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(DEMO_WIZARD_FROM_EDITOR.testTimeoutMs);
    const demoWizardPage = new DemoWizardFromEditorPage(page);
    let prepareError: unknown;
    try {
      await demoWizardPage.prepareCase();
      await use(demoWizardPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoWizardPage.closeDemoWizard(),
      ]);
    }
  },
});
