import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900827-001';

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
 * Строит Email эмплои прогона: plus-адрес ящика IMAP с меткой кейса и прогона. Письма стенда на MAIL_DOMAIN
 * не доходят до ящика IMAP, а гостевой аккаунт флит-менеджера, который создаётся при первом переключении,
 * не удаляется, поэтому каждый прогон приглашает новый адрес.
 * @returns Адрес эмплои вида <ящик>+aa900827-emp-<метка прогона>@<домен ящика>.
 */
function buildEmployeeEmail(): string {
  return createRunEmail('aa900827-emp');
}

/** Данные кейса AA-900827-001: эмплои переключается между порталами через меню 9dot. */
export const EMPLOYEE_PORTAL_SWITCH = {
  caseId: CASE_ID,
  title: 'Эмплои может переключаться между порталами',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Вместо {{MAIL_LOCAL}}+aa900827-emp@{{MAIL_DOMAIN}} каждый прогон приглашает новый адрес ящика IMAP ' +
          '(createRunEmail("aa900827-emp")): письма на MAIL_DOMAIN не приходят в ящик IMAP; после Cleanup кейса ' +
          'эмплои прогона удаляется из "Manage Employees" техника A.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои прогона в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900827', lastName: 'switch' },
  /** Таймаут теста: приглашение с письмом (до 5 мин), приём приглашения, вход, переключения, уборка. */
  testTimeoutMs: 900_000,
  routes: {
    /** Префикс адресов портала флит-менеджера. */
    fleetPortal: '/eld/',
  },
  /** Страница "Logs" портала флит-менеджера (/eld/wp/logs?sortBy=date&sortDir=desc). */
  fleetLogsUrl: /\/eld\/wp\/logs(\?|$)/,
  roles: {
    /** Аккаунт эмплои техника A. */
    technicianEmployee: 'technicianEmployee',
    /** Аккаунт эмплои на портале флит-менеджера (гостевой аккаунт main company). */
    fleetManagerGuest: 'eldFleetManagerGuest',
  },
  texts: {
    gotIt: 'Got it!',
    /** Заголовок меню 9dot ("APPLICATIONS"; регистр задаёт CSS). */
    applicationsTitle: /^\s*applications\s*$/i,
    /** Пункт удаления в меню 3dot: "Delete invite" у ожидающего, "Delete employee" у активного эмплои. */
    deleteEmployee: /^\s*Delete (invite|employee)\s*$/,
    /** Заголовок портала флит-менеджера ("FLEET MANAGER"; регистр задаёт CSS). */
    fleetManagerPortalTitle: /^\s*fleet manager\s*$/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    applications: '1.1 Отображается список "APPLICATIONS".',
    portalOpened: '2.1 Открывается выбранный портал.',
  },
};
