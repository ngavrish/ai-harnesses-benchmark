import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900826-001';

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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900826-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а каждый повтор создаёт своего эмплои.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900826-emp-r${attempt}` : 'aa900826-emp');
}

/** Данные кейса AA-900826-001: повторный вход эмплои открывает последний посещённый портал и аккаунт. */
export const EMPLOYEE_LAST_PORTAL_RELOGIN = {
  caseId: CASE_ID,
  title: 'Существующий эмплои после входа открывает последний посещённый портал и аккаунт',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаётся на адресе MAIL_IMAP_USER с меткой +aa900826-emp-<метка прогона> ' +
          '(письма стенда на MAIL_DOMAIN не доходят до ящика IMAP): техник A приглашает его кнопкой ' +
          '"Invite employee", эмплои завершает регистрацию по ссылке из письма в отдельном профиле браузера ' +
          'с паролем TEST_PASSWORD, затем входит в браузере теста, открывает портал "Technician" ' +
          '(аккаунт эмплои) и выходит через меню пользователя.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, завершение регистрации, первый вход, шаг и Cleanup. */
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц стенда после входа и выхода. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login', portal: '/wp/' },
  loginCodes: { ok: 'OK' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900826', lastName: 'emp' },
  texts: {
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite". */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
  },
  /** Алиас роли аккаунта эмплои техника (operation/info user.roleRealm.alias). */
  employeeRole: 'technicianEmployee',
  /** Заголовок портала эмплои техника A: " technician | autotester (employee) ". */
  employeePortalTitle: /^\s*technician\s*\|\s*autotester\s*\(employee\)\s*$/i,
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    lastPortal:
      '1.1 Открывается портал и аккаунт, которые эмплои посещал последними в этом браузере.',
  },
};
