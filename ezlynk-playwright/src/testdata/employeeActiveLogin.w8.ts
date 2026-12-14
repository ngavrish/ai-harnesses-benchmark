import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900820-001';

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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900820-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а эмплои создаётся заново в каждом повторе.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900820-emp-r${attempt}` : 'aa900820-emp');
}

/** Данные кейса AA-900820-001: зарегистрированный Active эмплои входит в аккаунт эмплои. */
export const EMPLOYEE_ACTIVE_LOGIN = {
  caseId: CASE_ID,
  title: 'Зарегистрированный Active эмплои входит в аккаунт эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаётся в Preconditions на адресе MAIL_LOCAL с меткой +aa900820-emp-<метка прогона>: ' +
          'техник A приглашает его кнопкой "Invite employee" ("AA-900820" "active"), эмплои завершает ' +
          'регистрацию по ссылке из письма (IMAP) с паролем TEST_PASSWORD, статус "Active" проверяется ' +
          'в "Manage Employees" техника A.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, регистрация, шаги и Cleanup. */
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц стенда после входа и выхода. */
  portalLoadTimeoutMs: 180_000,
  /** Задержка app-button: клик раньше 300 мс после загрузки документа теряется. */
  buttonClickDelayMs: 300,
  /** Попытки прочитать сведения о сессии из ответа operation/info при перезагрузке страницы. */
  infoReadAttempts: 3,
  routes: { login: '/account/login', portal: '/wp/', customers: '/wp/customers' },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  infoRequest: { path: '/api/web-application/operation/info', method: 'GET' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Роль аккаунта эмплои техника в портале техника. */
  employeeRole: 'technicianEmployee',
  /** Статус эмплои в "Manage Employees" техника. */
  employeeStatus: 'Active',
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900820', lastName: 'active' },
  /** Письмо-приглашение и страница завершения регистрации эмплои. */
  inviteMail: {
    /** Текст кнопки-ссылки письма-приглашения. */
    button: /complete\s+registration/i,
    /** Сообщение страницы приглашения после успешной регистрации эмплои. */
    completed: /successfully completed the registration/i,
  },
  texts: {
    logIn: 'Log in',
    logOut: 'Log out',
    accessNow: 'Access now',
    gotIt: 'Got it!',
    privacy: 'Please read and accept Privacy Policy',
    /** Заголовок портала аккаунта эмплои: "technician | <компания> (employee)". */
    employeePortalTitle: /\(employee\)/i,
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite". */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
  },
  /** После входа приложение открывает страницу портала (экран выбора портала). */
  portalUrl: /\/wp\//,
  /** Страница аккаунта эмплои техника после "Access now". */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    loggedIn: '1.1 Вход выполнен, создана сессия эмплои.',
    employeeAccount: '2.1 Открывается страница аккаунта эмплои.',
  },
};
