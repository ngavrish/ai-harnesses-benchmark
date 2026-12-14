import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900828-001';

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
 * Строит Email пользователя кейса: {{MAIL_LOCAL}}+aa900828-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Зарегистрированный логин повторно по ссылке приглашения не регистрируется, поэтому у повтора свой адрес.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес пользователя с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900828-emp-r${attempt}` : 'aa900828-emp');
}

/**
 * Экранирует строку для подстановки в регулярное выражение.
 * @param text — Исходная строка.
 * @returns Строка с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Название собственной компании техника пользователя кейса (main company) с меткой прогона. */
const OWN_COMPANY = createRunName('AA-900828 emp');

/** Данные кейса AA-900828-001: эмплои с аккаунтами других типов переключается между аккаунтами. */
export const EMPLOYEE_ACCOUNT_SWITCH = {
  caseId: CASE_ID,
  title: 'Эмплои с аккаунтами других типов переключается между аккаунтами в меню аккаунта',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому пользователь кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900828-emp-<метка прогона>: техник A приглашает его через ' +
          '"INVITE EMPLOYEE", пользователь принимает приглашение по письму с паролем TEST_PASSWORD и заполняет ' +
          'форму "Fill in to complete the registration" (собственный аккаунт main company с меткой прогона).',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, приём приглашения, регистрация техника, шаги и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала и смены аккаунта: на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login' },
  loginCodes: { ok: 'OK' },
  /** Запрос формы "Fill in to complete the registration" техника. */
  technicianRequest: { path: '/api/web-application/operation/confirm-technician', method: 'POST' },
  /** Роли operation/info user.roleRealm: собственный аккаунт техника и аккаунт эмплои техника. */
  roles: { ownTechnician: 'technician', technicianEmployee: 'technicianEmployee' },
  /** Компания техника A, пригласившего эмплои ("autotester"). */
  employerCompany: 'autotester',
  ownCompany: OWN_COMPANY,
  /** "Name displayed" и "Contact phone" формы "Fill in to complete the registration". */
  technicianForm: { name: OWN_COMPANY, phone: '+12025550128' },
  invitee: { firstName: 'AA-900828', lastName: 'emp' },
  texts: {
    /** Пункт роли эмплои в "Roles Shared with Me": "Employee at autotester". */
    employeeAt: /Employee at autotester/,
    /** Заголовок портала эмплои техника A ("TECHNICIAN | AUTOTESTER (EMPLOYEE)" после CSS). */
    employeePortalTitle: /^\s*technician\s*\|\s*autotester\s*\(employee\)\s*$/i,
    /** Заголовок портала собственного аккаунта техника: "technician | <своя компания>". */
    ownPortalTitle: new RegExp(
      `^\\s*technician\\s*\\|\\s*${formatRegExpLiteral(OWN_COMPANY)}\\s*$`,
      'i',
    ),
  },
  /** Адрес страницы портала техника (не онбординг). */
  portalUrl: /\/wp\/(?!onboarding)/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    employeeAccount: '1.1 Открывается аккаунт эмплои, в заголовке "(EMPLOYEE)".',
    ownAccount: '2.1 Открывается собственный аккаунт пользователя.',
  },
};
