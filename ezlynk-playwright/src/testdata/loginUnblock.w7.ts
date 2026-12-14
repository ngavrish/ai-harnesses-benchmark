import { readRunTag } from './runData.w5.js';
/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900025-001';

/** Данные кейса AA-900025-001: кнопка "Unblock login" в письме возвращает статус "Active". */
export const LOGIN_UNBLOCK = {
  caseId: CASE_ID,
  title: 'Кнопка "Unblock login" в письме меняет статус пользователя с "Blocked" на "Active"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'на домене MAIL_IMAP_USER с меткой +aa900025[-N]-<метка прогона>; "Name displayed" — ' +
          '"AA-900025 tech <метка прогона>" (метка прогона по context/README).',
      },
    ],
  },
  /** Адрес стенда и пароль кейса — только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      password: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  /** Администратор стенда: статус пользователя виден в глобальном поиске админки. */
  get admin() {
    return {
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return {
      name: `AA-900025 tech ${readRunTag()}`,
      phone: '+12025550125',
    };
  },
  emailTag: 'aa900025',
  wrongPassword: 'Wrong900025!',
  failedAttempts: 10,
  texts: {
    loginHeader: /LOG IN TO EZ LYNK/i,
    lockedHeader: /^\s*Your login is temporarily blocked\s*$/i,
    blockMailSubject: 'Your login is temporarily blocked',
    unblockButton: 'Unblock login',
    statusLabel: /^\s*Status\s*$/,
    blocked: /^\s*Blocked\s*$/i,
    active: /^\s*Active\s*$/i,
    logOut: 'Log out',
    gotIt: 'Got it!',
    /** Заголовок портала техника: " technician | <Name displayed> ". */
    technicianPortalTitle: /^\s*technician\s*\|/i,
  },
  routes: {
    login: '/account/login',
    locked: /\/account\/locked/,
    portal: '/wp/',
    customers: /\/wp\/customers(\?|$)/,
    /** Страница "Customers": её открытие в новой вкладке показывает, есть ли сессия. */
    customersPage: '/wp/customers',
    adminSearch: '/wp/search',
  },
  api: {
    login: '/api/account/login',
    info: '/api/web-application/operation/info',
  },
  /** Клик app-button раньше 300 мс после загрузки страницы теряется. */
  buttonClickDelayMs: 300,
  pageTimeoutMs: 60_000,
  mailWaitMs: 180_000,
  mailPollIntervalMs: 5_000,
  /** Ожидание смены статуса в админке после перехода по ссылке. */
  statusWaitMs: 60_000,
  statusPollIntervalMs: 5_000,
  cleanupTimeoutMs: 90_000,
  testTimeoutMs: 900_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    unblockButton: '1.1 В письме отображается кнопка "Unblock login".',
    statusActive: '2.1 Статус пользователя изменяется с "Blocked" на "Active".',
    loginForm:
      '4.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    session: '6.1 Создаётся аутентифицированная сессия пользователя.',
  },
};
