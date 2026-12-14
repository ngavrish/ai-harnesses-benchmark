import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900825-001';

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
 * Строит Email нового эмплои кейса: {{MAIL_LOCAL}}+aa900825-new[-rN]-<метка прогона> на домене ящика IMAP.
 * Кейсу нужен эмплои, который входит впервые, поэтому каждый повтор приглашает новый адрес.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900825-new-r${attempt}` : 'aa900825-new');
}

/** Данные кейса AA-900825-001: новый эмплои при выборе портала AA попадает в аккаунт эмплои. */
export const EMPLOYEE_NEW_PORTAL_ACCESS = {
  caseId: CASE_ID,
  title:
    'Новый эмплои при выборе портала AA попадает в аккаунт эмплои с ограниченным набором функций',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому новый эмплои кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900825-new-<метка прогона>: техник A приглашает его через ' +
          '"INVITE EMPLOYEE", эмплои принимает приглашение по письму с паролем TEST_PASSWORD и входит впервые.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, приём приглашения, вход, шаг и Cleanup. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала: под нагрузкой стенд отдаёт страницы дольше минуты. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login' },
  loginCodes: { ok: 'OK' },
  /** Роль аккаунта эмплои техника (operation/info user.roleRealm.alias). */
  roles: { technicianEmployee: 'technicianEmployee' },
  invitee: { firstName: 'AA-900825', lastName: 'new' },
  texts: {
    settingsMenu: 'Settings',
    /** Заголовок портала эмплои техника A ("TECHNICIAN | AUTOTESTER (EMPLOYEE)" после CSS). */
    employeePortalTitle: /^\s*technician\s*\|\s*autotester\s*\(employee\)\s*$/i,
    /**
     * Пункты бокового меню техника A, которых нет у эмплои: "Configurations", "Sharing To Techs"
     * (Tech-to-Tech ECU Profile Sharing), "Technician App Information", "Manage Employees" (AA-900830/831).
     */
    technicianOnlyMenu:
      /^\s*(Configurations|Sharing To Techs|Technician App Information|Manage Employees)\s*$/,
    /** Пункты "Settings" эмплои. */
    employeeSettingsMenu: ['Company Information', 'User Information'],
  },
  /** Адрес страницы портала техника (не онбординг). */
  portalUrl: /\/wp\/(?!onboarding)/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    employeePortal:
      '1.1 Открывается портал AA в аккаунте эмплои ("(EMPLOYEE)" в заголовке); доступен ограниченный набор функций (см. AA-900830 и AA-900831).',
  },
};
