import { EcuProfileRenameValidationPage } from '../pages/EcuProfileRenameValidationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RENAME_VALIDATION } from './ecuProfileRenameValidation.js';

/**
 * Фикстура кейса AA-900486-001: вход техником A и вкладка INFO "AAT-REAL pub 5" до теста; после теста
 * закрывает окно "RENAME PROFILE" без сохранения.
 */
export const test = defineTest.extend<{ renameValidationPage: EcuProfileRenameValidationPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя второго профиля.
   */
  renameValidationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RENAME_VALIDATION.testTimeoutMs);
    const renameValidationPage = new EcuProfileRenameValidationPage(page);
    let prepareError: unknown;
    try {
      await renameValidationPage.prepareRenameValidationCase();
      await use(renameValidationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => renameValidationPage.closeRenameModal(),
      ]);
    }
  },
});
