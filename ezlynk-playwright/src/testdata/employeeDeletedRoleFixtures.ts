import { EmployeeDeletedRolePage } from '../pages/EmployeeDeletedRolePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_DELETED_ROLE as data } from './employeeDeletedRole.js';

/**
 * Фикстура кейса AA-900038-001: до теста (Preconditions) готовит техника, роль эмплои которого удалила
 * пригласившая компания, и открывает "Customers" его аккаунта; после теста (Cleanup) выходит из аккаунта
 * и удаляет письма кейса (удаление роли по кейсу не откатывается).
 */
export const test = defineTest.extend<{
  employeeDeletedRolePage: EmployeeDeletedRolePage;
}>({
  /**
   * Готовит аккаунт техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации, приглашение и письма.
   */
  employeeDeletedRolePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const rolesPage = new EmployeeDeletedRolePage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await rolesPage.prepareCase();
      await use(rolesPage);
    } finally {
      await rolesPage.cleanUpCase();
    }
  },
});
