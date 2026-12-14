import { TechnicianAppInformationNameEditPage } from '../pages/TechnicianAppInformationNameEditPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900781-001: вход техником A и фиксация исходного "Name displayed" до теста;
 * возврат исходного значения после теста (Cleanup).
 */
export const test = defineTest.extend<{ nameEditPage: TechnicianAppInformationNameEditPage }>({
  /**
   * Готовит страницу Technician App Information и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  nameEditPage: async ({ page }, use) => {
    const nameEditPage = new TechnicianAppInformationNameEditPage(page);
    let prepareError: unknown;
    try {
      await nameEditPage.prepareCase();
      await use(nameEditPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => nameEditPage.restoreOriginalName(),
      ]);
    }
  },
});
