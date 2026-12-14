import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900821-001';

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
 * Строит Email нового эмплои кейса: {{MAIL_LOCAL}}+aa900821-new[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а эмплои кейса должен ещё ни разу не входить.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900821-new-r${attempt}` : 'aa900821-new');
}

/** Данные кейса AA-900821-001: новый эмплои после входа видит экран выбора портала. */
export const EMPLOYEE_FIRST_LOGIN_PORTAL = {
  caseId: CASE_ID,
  title: 'Новый эмплои после входа видит экран выбора портала',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаётся на новом адресе MAIL_IMAP_USER с меткой +aa900821-new-<метка прогона> ' +
          '(адрес обязан быть новым в каждом прогоне, письмо-приглашение читается по IMAP): техник A ' +
          'приглашает его кнопкой "Invite employee", эмплои завершает регистрацию по ссылке из письма ' +
          'в отдельном профиле браузера с паролем TEST_PASSWORD.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, завершение регистрации, шаг и Cleanup. */
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц стенда после входа и выхода. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login' },
  loginCodes: { ok: 'OK' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900821', lastName: 'new' },
  texts: {
    logOut: 'Log out',
    accessNow: /^\s*Access now\s*$/,
    /** Заголовки блоков; верхний регистр задан стилями, textContent хранит исходный регистр. */
    technician: /^\s*technician\s*$/i,
    fleetManager: /^\s*fleet manager\s*$/i,
    /** Пункт меню 3dot строки эмплои: "Delete employee" (принятое приглашение) или "Delete invite". */
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
  },
  /** Адрес экрана выбора портала. */
  onboardingUrl: /\/wp\/onboarding(\?|$)/,
  onboardingTitle: 'Select Portal - EZ LYNK',
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalSelection: '1.1 Отображается экран выбора портала.',
  },
};
