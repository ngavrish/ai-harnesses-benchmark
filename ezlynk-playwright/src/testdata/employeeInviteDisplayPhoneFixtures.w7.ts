import { EmployeeInviteDisplayPhonePage } from '../pages/EmployeeInviteDisplayPhonePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { EMPLOYEE_INVITE_DISPLAY_PHONE as data } from './employeeInviteDisplayPhone.w7.js';

/**
 * Фикстура кейса AA-900787-001: до теста (Preconditions) готовит подтверждённого техника
 * с "Contact phone" +12025550187 и выключенным "Display phone in emails"; после теста (Cleanup)
 * выключает переключатель, удаляет приглашение опцией "Delete invite" и письма приглашаемому.
 */
export const test = defineTest.extend<{
  employeeInviteDisplayPhonePage: EmployeeInviteDisplayPhonePage;
}>({
  /**
   * Готовит страницу Technician App Information техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письма.
   */
  employeeInviteDisplayPhonePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianPage = new EmployeeInviteDisplayPhonePage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await technicianPage.prepareCase();
      await use(technicianPage);
    } finally {
      await technicianPage.cleanUp();
    }
  },
});
