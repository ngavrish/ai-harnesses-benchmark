import { EcuProfileAddWizardPrefillPage } from '../pages/EcuProfileAddWizardPrefillPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ADD_WIZARD_PREFILL } from './ecuProfileAddWizardPrefill.js';

/**
 * Фикстура кейса AA-900268-001: вход техником A, вкладка PUBLIC с записанной первой папкой Cal ID;
 * после теста закрывает визард "Add ECU Profile" крестиком без создания профиля.
 */
export const test = defineTest.extend<{ addWizardPrefillPage: EcuProfileAddWizardPrefillPage }>({
  /**
   * Готовит вкладку PUBLIC, после теста закрывает визард и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  addWizardPrefillPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_ADD_WIZARD_PREFILL.testTimeoutMs);
    const addWizardPrefillPage = new EcuProfileAddWizardPrefillPage(page);
    let prepareError: unknown;
    try {
      await addWizardPrefillPage.prepareCase();
      await use(addWizardPrefillPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => addWizardPrefillPage.closeWizard(),
      ]);
    }
  },
});
