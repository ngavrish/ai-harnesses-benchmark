import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-901205-001';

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
 * Адрес сотрудника кейса {{MAIL_LOCAL}}+aa901205 с меткой прогона на домене ящика IMAP:
 * письма стенда на MAIL_DOMAIN до ящика не доходят, а стенд не даёт зарегистрировать логин повторно.
 * Метка прогона одна на воркер, поэтому в адрес входит номер выполнения теста (повтор и retry).
 * @param execution Номер выполнения теста в воркере, например r0t0.
 * @returns Адрес сотрудника кейса.
 */
function buildEmployeeEmail(execution: string): string {
  return createRunEmail(`aa901205-${execution}`);
}

/** Данные кейса AA-901205-001: удаление сотрудника поддержки не удаляет логин и гостевого техника. */
export const SUPPORT_EMPLOYEE_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление сотрудника удаляет только его аккаунт поддержки и не удаляет логин пользователя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин сотрудника кейса ' +
          'регистрируется на адресе MAIL_IMAP_USER с меткой +aa901205-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: регистрация и письмо подтверждения, приглашение и письмо, приём, удаление, вход. */
  testTimeoutMs: 720_000,
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button (300 мс) с запасом 100 мс, отсчёт performance.now() в браузере. */
  buttonClickDelayMs: 400,
  /** Попытки перечитать аккаунты пользователя перезагрузкой портала (переход мог прервать ответ). */
  rolesReadAttempts: 3,
  routes: {
    login: '/account/login',
    onboarding: '/wp/onboarding',
    portal: '/wp/',
    employeeList: '/wp/adminEmployee/list',
  },
  /** GET operation/info: приложение отправляет его при каждой загрузке портала. */
  infoRequest: { path: '/api/web-application/operation/info', method: 'GET' },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  inviteRequest: { path: '/api/admin/adminEmployee/invite', method: 'POST' },
  employeeListRequest: { path: '/api/admin/adminEmployee/list', method: 'GET' },
  deleteEmployeeRequest: { pathPrefix: '/api/admin/adminEmployee/', method: 'DELETE' },
  inviteMail: {
    /** Текст ссылки письма-приглашения, ведущей на завершение регистрации. */
    button: /complete|confirm|regist|accept|join/i,
    /** Запасной признак ссылки приглашения в адресе. */
    href: /confirmEmail/i,
    /** Ожидание письма: до 5 минут. */
    waitMs: 300_000,
    pollIntervalMs: 10_000,
    /** Запас по дате поиска писем до отправки приглашения. */
    sinceOffsetMs: 24 * 60 * 60 * 1000,
  },
  /** Тема письма подтверждения логина: письмом-приглашением не считается. */
  confirmMailSubject: /Confirm your EZ LYNK login/i,
  /** Повторное открытие страницы входа, если стенд отдал её пустой. */
  loginForm: { timeoutMs: 90_000, attemptMs: 20_000, intervalsMs: [2_000, 5_000] },
  /** Повторы чтения ящика IMAP при сбое подключения к почтовому серверу. */
  imapRetry: { timeoutMs: 120_000, intervalsMs: [5_000, 10_000] },
  /** Коды ответа POST /api/account/login (тело error). */
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  /** Алиасы ролей аккаунтов пользователя в GET /operation/info. */
  roles: {
    guest: 'technicianGuest',
    employeeFull: 'adminEmployeeFull',
    /** Любой аккаунт сотрудника поддержки (Full или ELD-only). */
    employeeAny: /^adminEmployee/,
  },
  /** Имя сотрудника в форме приёма приглашения (обязательное, ASCII). */
  employeeName: 'AA-901205 support',
  /** Contact phone формы приглашения существующего логина (тестовый номер США). */
  employeePhone: '2025550163',
  /** Предельное число экранов мастера приёма приглашения (форма и юридические документы). */
  maxAcceptScreens: 5,
  texts: {
    logIn: 'Log in',
    logOut: 'Log out',
    full: /^\s*Full\s*$/,
    sendInvitation: 'Send invitation',
    employeeSearch: 'Search by name, email',
    deleteEmployee: /^\s*Delete employee\s*$/,
    /** Заголовок окна в DOM "Delete this employee?", заглавными он отображается через CSS. */
    deleteModalTitle: /^\s*Delete this employee\?\s*$/i,
    deleteConfirm: /^\s*Delete\s*$/,
    activeStatus: /^\s*Active\s*$/,
    namePlaceholder: 'Enter name',
    submit: /^\s*Submit\s*$/,
    completed: /You.ve successfully completed the registration/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Delete employee".',
    deleteModal: '2.1 Открывается модальное окно "DELETE THIS EMPLOYEE?".',
    employeeAbsent:
      '3.1 Сотрудник {{MAIL_LOCAL}}+aa901205@{{MAIL_DOMAIN}} отсутствует в списке; аккаунт поддержки удалён, гостевой аккаунт техника остался.',
    loginKept:
      '3.2 Логин {{MAIL_LOCAL}}+aa901205@{{MAIL_DOMAIN}} не удалён: вход с паролем {{TEST_PASSWORD}} возможен.',
  },
};
