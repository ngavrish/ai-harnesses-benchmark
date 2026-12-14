import { TechnicianAppEditExitPage } from '../pages/TechnicianAppEditExitPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900788-001: вход техником A и фиксация исходного "Name displayed" до теста;
 * после теста (Cleanup) — страховочный возврат исходного имени, если стенд сохранил значение кейса.
 */
export const test = defineTest.extend<{ editExitPage: TechnicianAppEditExitPage }>({
  /**
   * Готовит страницу Technician App Information и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  editExitPage: async ({ page }, use) => {
    const editExitPage = new TechnicianAppEditExitPage(page);
    let prepareError: unknown;
    try {
      await editExitPage.prepareCase();
      await use(editExitPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editExitPage.restoreOriginalName(),
      ]);
    }
  },
});
