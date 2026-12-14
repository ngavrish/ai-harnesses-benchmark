import { EcuProfileCanCommandPage } from '../pages/EcuProfileCanCommandPage.w8-1.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900396-001: вход техником A, копия профиля и визард на шаге "2. Add command"
 * до теста; закрытие визарда, удаление CAN-команды и копии профиля после теста.
 */
export const test = defineTest.extend<{ canCommandPage: EcuProfileCanCommandPage }>({
  /**
   * Готовит визард создания CAN-команды и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  canCommandPage: async ({ page }, use) => {
    const canCommandPage = new EcuProfileCanCommandPage(page);
    let prepareError: unknown;
    try {
      await canCommandPage.prepareCanCommandCase();
      await use(canCommandPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canCommandPage.closeWizardIfOpen(),
        () => canCommandPage.removeCommandIfCreated(),
        () => canCommandPage.deleteCaseProfiles(),
      ]);
    }
  },
});
