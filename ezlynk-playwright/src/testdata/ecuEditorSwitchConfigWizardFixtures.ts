import { EcuEditorSwitchConfigWizardPage } from '../pages/EcuEditorSwitchConfigWizardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/** Тайм-аут теста: открытие редактора на стенде бывает дольше минуты. */
const TEST_TIMEOUT_MS = 600000;

/**
 * Фикстура кейса AA-900699-001: вход техником A, проверка конфигураций профиля и страница
 * "ECU Profiles" до теста; закрытие визарда без сохранения и ECU Editor после теста.
 */
export const test = defineTest.extend<{ switchWizardPage: EcuEditorSwitchConfigWizardPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличенного тайм-аута.
   */
  switchWizardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(TEST_TIMEOUT_MS);
    const switchWizardPage = new EcuEditorSwitchConfigWizardPage(page);
    let prepareError: unknown;
    try {
      await switchWizardPage.prepareCase();
      await use(switchWizardPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => switchWizardPage.cleanUpCase(),
      ]);
    }
  },
});
