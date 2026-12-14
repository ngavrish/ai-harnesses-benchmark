import { UploadProfileWizardPage } from '../pages/UploadProfileWizardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900265-001: вход техником A и пустая страница "ECU EDITOR" перед тестом;
 * закрытие визарда создания ECU-профиля без создания профиля после теста.
 */
export const test = defineTest.extend<{ uploadWizardPage: UploadProfileWizardPage }>({
  /**
   * Готовит страницу ECU Editor и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  uploadWizardPage: async ({ page }, use) => {
    const uploadWizardPage = new UploadProfileWizardPage(page);
    let prepareError: unknown;
    try {
      await uploadWizardPage.prepareCase();
      await use(uploadWizardPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => uploadWizardPage.closeWizard(),
      ]);
    }
  },
});
