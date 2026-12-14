import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900802-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900802-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а зарегистрированный логин
 * повторно по ссылке приглашения не регистрируется.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900802-emp-r${attempt}` : 'aa900802-emp');
}

/** Данные кейса AA-900802-001: статус эмплои применяется только к его аккаунту эмплои. */
export const EMPLOYEE_STATUS_SCOPE = {
  caseId: CASE_ID,
  title: 'Статус эмплои применяется только к его аккаунту эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900802-emp-<метка прогона>: техник A приглашает его, ' +
          'эмплои принимает приглашение по письму с паролем TEST_PASSWORD и получает свой аккаунт ' +
          'техника "My Technician Account"; строка эмплои находится поиском "Search by name, email".',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, приём приглашения, шаги и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала и смены аккаунта: на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login' },
  loginCodes: { ok: 'OK' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Сохранение статуса из списка "Status": PUT ?id=&version=&status=. */
  statusRequest: { path: '/api/companyEmployee/status', method: 'PUT' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Значения списка "Status" строки эмплои. */
  statuses: { active: 'Active', notActive: 'Not active', pending: 'Pending' },
  /**
   * Алиас роли собственного аккаунта техника "My Technician Account" (operation/info roleRealm.alias):
   * эмплои без регистрации техником входит guest-техником (ответ F.91).
   */
  roles: { ownTechnician: 'technicianGuest' },
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900802', lastName: 'emp' },
  texts: {
    notActiveStatus: /^\s*Not active\s*$/,
    /** Пункт роли эмплои в "Roles Shared with Me": "Employee at <компания>". */
    employeeAt: /Employee at/,
    noRolesPlaceholder:
      /^\s*If you accept a role in the future, you will be able to switch to the role here\.\s*$/,
    ownAccount: /^\s*My Technician Account\s*$/,
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite". */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
  },
  /** Адрес страницы портала техника (не выбор портала). */
  portalUrl: /\/wp\/(?!onboarding)/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    statusNotActive: '1.1 Статус "Not active" отображается в строке эмплои.',
    ownAccount:
      '3.1 Вход выполняется, открывается собственный аккаунт пользователя ("My Technician Account"); ' +
      'статус "Not active" на него не влияет.',
    noEmployeeRole: '4.1 Роли "Employee at <компания>" в списке нет.',
  },
};
