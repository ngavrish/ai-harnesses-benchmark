import { TechnicianAppInformationPhoneEditPage } from '../pages/TechnicianAppInformationPhoneEditPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900782-001: вход техником A и фиксация исходного "Contact phone" до теста;
 * возврат исходного значения после теста (Cleanup).
 */
export const test = defineTest.extend<{ phoneEditPage: TechnicianAppInformationPhoneEditPage }>({
  /**
   * Готовит страницу Technician App Information и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  phoneEditPage: async ({ page }, use) => {
    const phoneEditPage = new TechnicianAppInformationPhoneEditPage(page);
    let prepareError: unknown;
    try {
      await phoneEditPage.prepareCase();
      await use(phoneEditPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => phoneEditPage.restoreOriginalPhone(),
      ]);
    }
  },
});
