import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900818-001';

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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900818-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а зарегистрированный логин
 * повторно по ссылке приглашения не регистрируется.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900818-emp-r${attempt}` : 'aa900818-emp');
}

/** Данные кейса AA-900818-001: неактивный эмплои теряет только аккаунт эмплои текущей компании. */
export const EMPLOYEE_INACTIVE_OTHER_ACCOUNT = {
  caseId: CASE_ID,
  title: 'Неактивный эмплои теряет только аккаунт эмплои текущей компании',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900818-emp-<метка прогона>: техник A приглашает его, ' +
          'эмплои принимает приглашение по письму с паролем TEST_PASSWORD, техник A выбирает "Not active".',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, приём приглашения, статус, шаги и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала и смены аккаунта: на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login' },
  loginCodes: { ok: 'OK' },
  /**
   * Роли operation/info user.roleRealm: собственный аккаунт техника пользователя, принявшего только
   * приглашение эмплои, — гостевой аккаунт техника "My Technician Account" (technicianGuest, ответ F.91).
   */
  roles: { ownTechnician: 'technicianGuest', technicianEmployee: 'technicianEmployee' },
  invitee: { firstName: 'AA-900818', lastName: 'inactive' },
  texts: {
    /** Пункт роли эмплои в "Roles Shared with Me": "Employee at <компания>". */
    employeeAt: /Employee at/,
    noRolesPlaceholder:
      /^\s*If you accept a role in the future, you will be able to switch to the role here\.\s*$/,
    ownAccount: /^\s*My Technician Account\s*$/,
  },
  /** Адрес страницы портала техника (не онбординг). */
  portalUrl: /\/wp\/(?!onboarding)/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    otherAccountOpened:
      '2.1 Вход выполняется, но аккаунт эмплои текущей компании не открывается: открывается другой аккаунт пользователя, заголовок без "(EMPLOYEE)".',
    employeeRoleAbsent: '3.1 Роли "Employee at <компания>" в списке нет.',
    otherAccountAvailable: '4.1 Другой аккаунт пользователя открывается и доступен.',
  },
};
