import { createRunEmail, createRunName } from './runData.js';
const CASE_ID = 'AA-900016-002';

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
 * Строит адрес кейса через createRunEmail: {{MAIL_LOCAL}}+aa900016-<роль>[-rR][-N]-<метка прогона> на домене
 * ящика IMAP (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP). Повторы теста в воркере (repeat-each,
 * retry) различаются суффиксом -rR; суффикс -N (с 2) — запасные адреса, если прежний остался непригодным.
 * @param role — Метка роли адреса: fm (флит-менеджер) или fmemp (эмплои флит-менеджера).
 * @param attempt — Номер адреса, начиная с 1.
 * @param repeat — Номер повтора теста в воркере (0 — без суффикса).
 * @returns Адрес кейса.
 */
function buildAddress(role: 'fm' | 'fmemp', attempt: number, repeat: number): string {
  const repeatSuffix = repeat > 0 ? `-r${repeat}` : '';
  const attemptSuffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900016-${role}${repeatSuffix}${attemptSuffix}`);
}

/**
 * Экранирует спецсимволы строки для подстановки в регулярное выражение.
 * @param text — Исходная строка.
 * @returns Экранированная строка.
 */
function buildLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Название перевозчика (компании) флит-менеджера кейса с меткой прогона (createRunName). */
const CARRIER_NAME = createRunName('AA-900016 fm');

/** Данные кейса AA-900016-002: повторный вход эмплои флит-менеджера открывает портал флит-менеджера и 9dot. */
export const FLEET_EMPLOYEE_RELOGIN = {
  caseId: CASE_ID,
  title: 'Повторный вход эмплои флит-менеджера открывает портал флит-менеджера, "Logs" и меню 9dot',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому флит-менеджер и эмплои кейса берутся ' +
          'на адресе MAIL_IMAP_USER с метками +aa900016-fm[-rR][-N]-<метка прогона> и ' +
          '+aa900016-fmemp[-rR][-N]-<метка прогона> (createRunEmail); аккаунт флит-менеджера после "Access now" ' +
          'активируется формой /eld/wp/fleet-manager/create с перевозчиком "AA-900016 fm <метка прогона>".',
      },
    ],
  },
  readEnv,
  /**
   * Строит адрес флит-менеджера кейса.
   * @param attempt — Номер адреса, начиная с 1.
   * @param repeat — Номер повтора теста в воркере.
   * @returns Адрес флит-менеджера.
   */
  buildFleetManagerEmail: (attempt: number, repeat: number): string =>
    buildAddress('fm', attempt, repeat),
  /**
   * Строит адрес эмплои кейса.
   * @param attempt — Номер адреса, начиная с 1.
   * @param repeat — Номер повтора теста в воркере.
   * @returns Адрес эмплои.
   */
  buildEmployeeEmail: (attempt: number, repeat: number): string =>
    buildAddress('fmemp', attempt, repeat),
  /** Сколько адресов флит-менеджера и эмплои перебирать в поисках пригодного. */
  maxEmailAttempts: 3,
  /** Таймаут теста: регистрация флит-менеджера, форма аккаунта, приглашение, письма и повторный вход. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки порталов (переход в портал на стенде занимает до минуты). */
  portalLoadTimeoutMs: 180_000,
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  fleetForm: { firstName: 'AA-900016', lastName: 'fm', carrierName: CARRIER_NAME },
  invitee: { firstName: 'AA-900016', lastName: 'fmemp' },
  roles: {
    technician: 'technician',
    fleetManagerEmployee: 'eldFleetManagerEmployee',
  },
  texts: {
    loginHeader: /log in to ez lynk/i,
    accessNow: 'Access now',
    technician: /^\s*Technician\s*$/,
  },
  /** Путь любой страницы портала после входа (/wp/... или /eld/wp/...). */
  portalPath: /\/wp\//i,
  /** Адрес страницы "Logs" портала флит-менеджера (с параметрами сортировки). */
  logsUrl: /\/eld\/wp\/logs(\?|$)/,
  /** Заголовок портала эмплои кейса: " fleet manager | AA-900016 fm <метка прогона> (employee) ". */
  employeePortalTitle: new RegExp(
    `^\\s*fleet manager\\s*\\|\\s*${buildLiteralPattern(CARRIER_NAME)}\\s*\\(employee\\)\\s*$`,
    'i',
  ),
  /** Класс активного пункта боковой панели. */
  activeLinkClass: /\bactive\b/,
  /** Запрещённые пункты меню 9dot: создание аккаунта администратора или сотрудника поддержки. */
  forbiddenPortals: /admin|support/i,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    logs: '3.1 Открывается ранее выбранный портал флит-менеджера и страница "Logs".',
    nineDot: '3.2 В верхней правой части страницы отображается иконка 9dot.',
    mainCompany:
      '4.1 В меню 9dot доступно действие самостоятельного создания аккаунта main company.',
    noAdminSupport:
      '4.2 В меню 9dot отсутствуют действия создания аккаунта администратора или сотрудника поддержки.',
  },
};
