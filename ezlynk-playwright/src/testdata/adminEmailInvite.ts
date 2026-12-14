import { EMPLOYEE_INVITE } from './employeeInvite.js';

const CASE_ID = 'AA-900806-001';

/** Данные кейса AA-900806-001: приглашение Email администратора отправляет письмо о регистрации эмплои. */
export const ADMIN_EMAIL_INVITE = {
  caseId: CASE_ID,
  title: 'Приглашение Email администратора отправляет письмо о регистрации эмплои @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'serial',
        description:
          'Email приглашаемого задан кейсом ({{ADMIN_EMAIL}}) и общий для всех прогонов: метку прогона добавить нельзя.',
      },
    ],
  },
  /**
   * Возвращает Email администратора из окружения ({{ADMIN_EMAIL}}).
   * @returns Адрес администратора.
   */
  buildAdminEmail(): string {
    return EMPLOYEE_INVITE.readEnv('ADMIN_EMAIL');
  },
  /** Таймаут теста: вход, приглашение и ожидание письма. */
  testTimeoutMs: 480_000,
  invitee: {
    firstName: 'AA-900806',
    lastName: 'admin',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    invitationListed: '3.1 Приглашение для Email администратора отображается в "Manage Employees".',
    registrationMail: '4.1 В ящик приходит письмо о регистрации эмплои.',
  },
};
