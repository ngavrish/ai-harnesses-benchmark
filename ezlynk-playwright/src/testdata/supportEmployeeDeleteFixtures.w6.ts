import { SupportEmployeeDeletePage } from '../pages/SupportEmployeeDeletePage.w6.js';
import { SupportEmployeeGuestTechnician } from '../pages/SupportEmployeeGuestTechnician.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { SUPPORT_EMPLOYEE_DELETE as data } from './supportEmployeeDelete.w6.js';

/**
 * Фикстура кейса AA-901205-001: до теста (Preconditions) готовит в отдельном браузерном контексте
 * логин сотрудника с гостевым аккаунтом техника, приглашает его администратором и принимает
 * приглашение; после теста (Cleanup) удаляет свою строку сотрудника, если она осталась, и свои письма.
 */
export const test = defineTest.extend<{
  supportEmployee: SupportEmployeeGuestTechnician;
  supportEmployeeDeletePage: SupportEmployeeDeletePage;
}>({
  /**
   * Сотрудник кейса в отдельном браузерном контексте ("другой браузер").
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест со страницей сотрудника.
   * @param info — Метаданные теста: номер повтора и retry входят в адрес сотрудника.
   */
  supportEmployee: async ({ browser }, use, info) => {
    const context = await browser.newContext();
    const employee = new SupportEmployeeGuestTechnician(
      await context.newPage(),
      data.readEnv('WEB_BASE_URL'),
      data.buildEmployeeEmail(`r${info.repeatEachIndex}t${info.retry}`),
    );
    try {
      await use(employee);
    } finally {
      await employee.cleanCase();
      await context.close();
    }
  },
  /**
   * Готовит "Manage Support Personnel" со строкой сотрудника кейса и выполняет Cleanup после теста.
   * @param fixtures — Страница теста и сотрудник кейса.
   * @param use — Выполняет тест с подготовленной страницей администратора.
   * @param info — Метаданные теста для таймаута.
   */
  supportEmployeeDeletePage: async ({ page, supportEmployee }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const admin = new SupportEmployeeDeletePage(
      page,
      data.readEnv('WEB_BASE_URL'),
      supportEmployee.email,
    );
    try {
      await admin.prepareDeleteCase(supportEmployee);
      await use(admin);
    } finally {
      await admin.cleanUpCase();
    }
  },
});
