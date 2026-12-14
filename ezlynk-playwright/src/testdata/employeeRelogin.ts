import { createRunEmail, createRunName } from './runData.js';
const CASE_ID = 'AA-900016-001';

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
 * ящика IMAP (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP). Метка прогона одна на воркер, поэтому
 * повторы теста (repeat-each, retry) различаются суффиксом -rR и каждый готовит своих техника и эмплои.
 * Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param role — Метка роли адреса: tech или temp.
 * @param attempt — Номер адреса, начиная с 1.
 * @param repeat — Номер повтора теста в воркере (0 — без суффикса).
 * @returns Адрес кейса.
 */
function buildAddress(role: 'tech' | 'temp', attempt: number, repeat: number): string {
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

/** "Name displayed" техника кейса с меткой прогона (createRunName). */
const TECHNICIAN_NAME = createRunName('AA-900016 tech');

/** Данные кейса AA-900016-001: повторный вход эмплои техника открывает портал техника и меню 9dot. */
export const EMPLOYEE_RELOGIN = {
  caseId: CASE_ID,
  title: 'Повторный вход эмплои техника открывает портал техника, "Customers" и меню 9dot',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник и эмплои кейса берутся ' +
          'на адресе MAIL_IMAP_USER с метками +aa900016-tech[-rR][-N]-<метка прогона> и ' +
          '+aa900016-temp[-rR][-N]-<метка прогона> (createRunEmail); "Name displayed" техника — ' +
          '"AA-900016 tech <метка прогона>" (createRunName).',
      },
    ],
  },
  readEnv,
  /**
   * Строит адрес техника кейса.
   * @param attempt — Номер адреса, начиная с 1.
   * @param repeat — Номер повтора теста в воркере.
   * @returns Адрес техника.
   */
  buildTechnicianEmail: (attempt: number, repeat: number): string =>
    buildAddress('tech', attempt, repeat),
  /**
   * Строит адрес эмплои кейса.
   * @param attempt — Номер адреса, начиная с 1.
   * @param repeat — Номер повтора теста в воркере.
   * @returns Адрес эмплои.
   */
  buildEmployeeEmail: (attempt: number, repeat: number): string =>
    buildAddress('temp', attempt, repeat),
  /** Сколько адресов эмплои перебирать в поисках пригодного. */
  maxEmployeeAttempts: 3,
  /** Таймаут теста: регистрация техника, приглашение и письма, приём приглашения, повторный вход. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки страниц портала и страницы входа. */
  pageLoadTimeoutMs: 60_000,
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10' },
  /** Алиас роли аккаунта эмплои техника. */
  employeeRole: /^technicianEmployee$/i,
  form: {
    name: TECHNICIAN_NAME,
    phone: '+12025550116',
  },
  invitee: {
    firstName: 'AA-900016',
    lastName: 'temp',
  },
  inviteMail: {
    /** Текст кнопки письма-приглашения, ведущей на завершение регистрации эмплои. */
    button: /complete\s+registration/i,
    /** Сообщение страницы приглашения после успешной регистрации эмплои. */
    completed: /successfully completed the registration/i,
  },
  texts: {
    loginHeader: /log in to ez lynk/i,
  },
  /** Адрес страницы "Customers" портала техника (с параметрами сортировки). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Заголовок портала эмплои техника кейса: " technician | AA-900016 tech <метка прогона> (employee) ". */
  employeePortalTitle: new RegExp(
    `^\\s*technician\\s*\\|\\s*${buildLiteralPattern(TECHNICIAN_NAME)}\\s*\\(employee\\)\\s*$`,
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
    customers: '3.1 Открывается ранее выбранный портал техника и страница "Customers".',
    nineDot: '3.2 В верхней правой части страницы отображается иконка 9dot.',
    mainCompany:
      '4.1 В меню 9dot доступно действие самостоятельного создания аккаунта main company.',
    noAdminSupport:
      '4.2 В меню 9dot отсутствуют действия создания аккаунта администратора или сотрудника поддержки.',
  },
};
