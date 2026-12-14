import { createRunEmail, createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901146-001';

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
 * Строит Email гостевого техника кейса: {{MAIL_LOCAL}}+aa901146-r<повтор>[-N]-<метка прогона> на домене
 * ящика IMAP. Каждый повтор берёт свой новый логин: гостевой техник не удаляется.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес гостевого техника.
 */
function buildEmail(repeat: number, attempt: number): string {
  return createRunEmail(`aa901146-r${repeat}${attempt > 1 ? `-${attempt}` : ''}`);
}

/** Полное имя гостевого техника кейса: имя логина с меткой прогона. */
const GUEST_NAME = createRunName('AA-901146 guest');

/** Данные кейса AA-901146-001: глобальный поиск администратора не находит гостевого техника. */
export const ADMIN_GUEST_TECHNICIAN_SEARCH = {
  caseId: CASE_ID,
  title: 'Глобальный поиск не находит гостевого техника без реального аккаунта флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется и ' +
          'подтверждается на адресе MAIL_IMAP_USER с меткой +aa901146-r<повтор>[-N]-<метка прогона>.',
      },
      {
        type: 'prep-difference',
        description:
          'Страница "Create a login" на стенде не принимает имя, поэтому полное имя логину задаётся ' +
          'в "Login Information" (поле "Name") до выхода из аккаунта.',
      },
    ],
  },
  buildEmail,
  readEnv,
  guestName: GUEST_NAME,
  /** Сколько адресов перебирать в поисках пригодного. */
  maxEmailAttempts: 5,
  /** Таймаут теста: регистрация, письмо подтверждения, гостевой техник, имя и поиск. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц стенда и ответов поиска. */
  pageLoadTimeoutMs: 60_000,
  /** Сколько раз открывать страницу, если стенд прервал навигацию своим переходом. */
  navigationAttempts: 3,
  /** Задержка app-button: клик раньше 300 мс после загрузки или отрисовки кнопки теряется. */
  buttonClickDelayMs: 300,
  routes: {
    login: '/account/login',
    signUp: '/account/signUp',
    onboarding: '/wp/onboarding',
    portal: '/wp/',
    loginInfo: '/wp/loginInfo',
    search: '/wp/search',
  },
  /** Запросы, которые отправляет само приложение в ответ на действия в UI (ожидаются, а не вызываются). */
  appRequests: {
    login: { path: '/api/account/login', method: 'POST' },
    signUp: { path: '/api/account/signUp', method: 'POST' },
    confirm: { path: '/api/account/confirm', method: 'GET' },
    info: { path: '/api/web-application/operation/info', method: 'GET' },
  },
  mail: {
    subject: 'Confirm your EZ LYNK login',
    button: /confirm\s+login/i,
    waitMs: 150_000,
    pollIntervalMs: 10_000,
    /** Неподтверждённый адрес мог быть зарегистрирован раньше прогона: письмо ищется за сутки. */
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  api: {
    /** GET /api/admin/user?email=<запрос> — поиск администратора. */
    adminUser: '/api/admin/user',
    /** POST /api/web-application/user — сохранение имени логина. */
    saveUser: '/api/web-application/user',
  },
  roles: { technician: 'technician', guest: 'technicianGuest', fleetPrefix: 'eldFleetManager' },
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  texts: {
    logIn: 'Log in',
    logOut: 'Log out',
    accessNow: 'Access now',
    gotIt: 'Got it!',
    checkEmail: 'Please check your email',
    privacy: 'Please read and accept Privacy Policy',
    loginInfoMenuItem: 'Login info',
    loginInfoTitle: 'Login Information',
    technicianSection: 'Technician',
    noUsersFound: 'No users found',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    absentByName: '2.1 Этот гостевой техник отсутствует в результатах поиска.',
    absentByEmail: '4.1 Этот гостевой техник отсутствует в результатах поиска.',
  },
};
