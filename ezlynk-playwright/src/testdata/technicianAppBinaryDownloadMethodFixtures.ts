import { TechnicianAppBinaryDownloadMethodPage } from '../pages/TechnicianAppBinaryDownloadMethodPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстуры кейса AA-900790-001: техник A — в основной сессии теста, техник B — в отдельном
 * браузерном контексте. Preconditions задают технику B код защиты скачивания, Cleanup возвращает
 * ему пароль EZ LYNK.
 */
export const test = defineTest.extend<{
  technicianA: TechnicianAppBinaryDownloadMethodPage;
  technicianB: TechnicianAppBinaryDownloadMethodPage;
}>({
  /**
   * Готовит сессию техника A на странице Technician App Information (данные не меняются).
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной сессией.
   */
  technicianA: async ({ page }, use) => {
    const technicianA = new TechnicianAppBinaryDownloadMethodPage(page, 'TECH_A');
    await technicianA.prepareCase('accountPassword');
    await use(technicianA);
  },
  /**
   * Готовит сессию техника B с кодом защиты скачивания и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленной сессией.
   */
  technicianB: async ({ browser }, use) => {
    const context = await browser.newContext();
    const technicianB = new TechnicianAppBinaryDownloadMethodPage(
      await context.newPage(),
      'TECH_B',
    );
    let prepareError: unknown;
    try {
      await technicianB.prepareCase('protectionCode');
      await use(technicianB);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => technicianB.restoreMethod(),
        () => context.close(),
      ]);
    }
  },
});
