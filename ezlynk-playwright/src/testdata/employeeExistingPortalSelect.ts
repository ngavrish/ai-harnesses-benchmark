import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900822-001';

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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900822-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а эмплои кейса создаётся заново в каждом повторе.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900822-emp-r${attempt}` : 'aa900822-emp');
}

/** Данные кейса AA-900822-001: существующий эмплои в новом браузере видит экран выбора портала. */
export const EMPLOYEE_EXISTING_PORTAL_SELECT = {
  caseId: CASE_ID,
  title:
    'Существующий эмплои, ранее не входивший в этом браузере, после входа видит экран выбора портала',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'PREP-NEW-822 воспроизводится в тесте: эмплои кейса создаётся на адресе MAIL_LOCAL с меткой ' +
          '+aa900822-emp-<метка прогона>; техник A приглашает его кнопкой "Invite employee" ("AA-900822" ' +
          '"existing"), эмплои завершает регистрацию по ссылке из письма (IMAP) с паролем TEST_PASSWORD, ' +
          'входит в отдельном профиле браузера ("другой браузер") и открывает портал техника. Шаг ' +
          'выполняется в профиле теста, где эмплои не входил.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: приглашение с письмом, регистрация, вход в другом браузере, шаг и Cleanup. */
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц стенда после входа и выхода. */
  portalLoadTimeoutMs: 180_000,
  routes: { login: '/account/login' },
  loginCodes: { ok: 'OK' },
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Роль аккаунта эмплои техника в портале техника. */
  employeeRole: 'technicianEmployee',
  /** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900822', lastName: 'existing' },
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
