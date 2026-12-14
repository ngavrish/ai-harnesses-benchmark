import { EmployeeRestrictedAccessPage } from '../pages/EmployeeRestrictedAccessPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_RESTRICTED_ACCESS as data } from './employeeRestrictedAccess.w5.js';

/**
 * Фикстура кейса AA-900831-001: до теста (Preconditions) техник A в отдельном контексте браузера
 * приглашает эмплои прогона, эмплои принимает приглашение по письму, техник A создаёт Demo-профиль,
 * эмплои входит и остаётся на экране выбора портала; после теста (Cleanup) техник A удаляет эмплои
 * прогона, письма-приглашения удаляются, контекст техника закрывается.
 */
export const test = defineTest.extend<{
  employeeRestrictedAccessPage: EmployeeRestrictedAccessPage;
}>({
  /**
   * Готовит сессии эмплои и техника A, выполняет уборку и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница эмплои и браузер для контекста техника A.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  employeeRestrictedAccessPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const techContext = await browser.newContext();
    const techPage = await techContext.newPage();
    const casePage = new EmployeeRestrictedAccessPage(page, techPage);
    let prepareError: unknown;
    try {
      await casePage.prepareCase();
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.cleanUpCase(),
        () => techContext.close(),
      ]);
    }
  },
});
