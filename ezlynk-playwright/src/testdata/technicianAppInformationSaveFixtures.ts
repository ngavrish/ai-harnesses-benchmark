import { TechnicianAppInformationNameEditPage } from '../pages/TechnicianAppInformationNameEditPage.wip.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TECHNICIAN_APP_INFORMATION_SAVE } from './technicianAppInformationSave.js';

/**
 * Фикстура кейса AA-900789-001: вход техником A и фиксация исходного "Name displayed" до теста;
 * возврат исходного значения после теста (Cleanup).
 */
export const test = defineTest.extend<{ saveEditPage: TechnicianAppInformationNameEditPage }>({
  /**
   * Готовит страницу Technician App Information и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  saveEditPage: async ({ page }, use) => {
    const saveEditPage = new TechnicianAppInformationNameEditPage(
      page,
      TECHNICIAN_APP_INFORMATION_SAVE,
    );
    let prepareError: unknown;
    try {
      await saveEditPage.prepareCase();
      await use(saveEditPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => saveEditPage.restoreOriginalName(),
      ]);
    }
  },
});
