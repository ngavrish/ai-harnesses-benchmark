import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900829-001';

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
 * Строит Email эмплои прогона: {{MAIL_LOCAL}}+aa900829-emp-<метка прогона>-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а гостевой аккаунт флит-менеджера не удаляется
 * (Cleanup кейса), поэтому каждый прогон приглашает новый адрес без аккаунта на портале "Fleet Manager".
 * @returns Адрес эмплои с меткой прогона и прогона.
 */
function buildEmployeeEmail(): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const variant = readRunTag();
  return `${local}+aa900829-emp-${variant}-${Date.now().toString(36)}@${domain}`;
}

/**
 * Данные кейса AA-900829-001: у эмплои без аккаунта на портале "Fleet Manager" при переключении
 * на этот портал создаётся гостевой аккаунт main company.
 */
export const EMPLOYEE_GUEST_FLEET_ACCOUNT = {
  caseId: CASE_ID,
  title:
    'У эмплои без аккаунта на другом портале при переключении создаётся гостевой аккаунт main company',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, а гостевой аккаунт флит-менеджера не удаляется: ' +
          'каждый прогон приглашает новый адрес MAIL_IMAP_USER с меткой +aa900829-emp-<метка прогона>-<прогон>; ' +
          'после выхода эмплои прогона удаляется из "Manage Employees" техника A.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Имя и фамилия эмплои прогона в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900829', lastName: 'guest' },
  /** Таймаут теста: приглашение с письмом (до 5 мин), приём приглашения, вход, переключения, уборка. */
  testTimeoutMs: 900_000,
  routes: {
    /** Префикс адресов портала флит-менеджера. */
    fleetPortal: '/eld/',
  },
  /** Страница "Logs" портала флит-менеджера (/eld/wp/logs?sortBy=date&sortDir=desc). */
  fleetLogsUrl: /\/eld\/wp\/logs(\?|$)/,
  /** Realm портала флит-менеджера в ответе GET /api/web-application/operation/info. */
  fleetRealm: 'eldFleetManagerRealm',
  roles: {
    /** Гостевой аккаунт main company на портале флит-менеджера. */
    fleetManagerGuest: 'eldFleetManagerGuest',
  },
  /** Подпись владельца аккаунта, если masterSignature совпадает с Email эмплои прогона. */
  ownSignature: 'employee-email',
  texts: {
    gotIt: 'Got it!',
    /** Пункт меню удаления у ожидающего ("Delete invite") и активного ("Delete employee") эмплои. */
    deleteEmployee: /^\s*Delete (invite|employee)\s*$/,
    /** Заголовок портала флит-менеджера ("FLEET MANAGER"; регистр задаёт CSS). */
    fleetManagerPortalTitle: /^\s*fleet manager\s*$/i,
    /** Контрол своей (main) компании в боковом меню портала флит-менеджера. */
    myFleetManagerAccount: /My Fleet Manager Account/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    guestAccount: '2.1 На другом портале создаётся гостевой аккаунт main company.',
  },
};
