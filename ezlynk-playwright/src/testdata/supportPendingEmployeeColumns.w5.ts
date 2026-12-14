import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-901200-001';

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
 * Строит Email приглашённого сотрудника кейса {{MAIL_LOCAL}}+aa901200-r<повтор>-<метка прогона>.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, поэтому адрес строится на домене MAIL_IMAP_USER.
 * @param attempt — Номер повтора теста в воркере (stable повторяет тест в одном процессе).
 * @returns Адрес приглашаемого сотрудника поддержки.
 */
function buildInviteeEmail(attempt: number): string {
  return createRunEmail(`aa901200-r${attempt}`);
}

/** Данные кейса AA-901200-001: пустые поля сотрудника поддержки со статусом "Pending". */
export const SUPPORT_PENDING_EMPLOYEE_COLUMNS = {
  caseId: CASE_ID,
  title: 'У сотрудника со статусом "Pending" пустые поля, кроме Email и Status',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому приглашение отправляется на адрес ' +
          'MAIL_IMAP_USER с меткой +aa901200-r<повтор>-<метка прогона>.',
      },
    ],
  },
  readEnv,
  buildInviteeEmail,
  /** Таймаут теста: вход, приглашение, Cleanup с ожиданием письма (до 2 минут). */
  testTimeoutMs: 300_000,
  pageLoadTimeoutMs: 60_000,
  /** Ответ POST приглашения иногда приходит дольше 15 с. */
  inviteResponseTimeoutMs: 120_000,
  /** Число попыток открыть список и удалить строку в Cleanup (стенд временно не отвечает). */
  cleanupOpenAttempts: 3,
  /** Ожидание письма-приглашения в Cleanup перед удалением. */
  cleanupMailWaitMs: 120_000,
  cleanupMailPollMs: 10_000,
  /** Задержка app-button (300 мс) с запасом 100 мс. */
  buttonClickDelayMs: 400,
  /** Запас по дате поиска писем-приглашений до начала прогона. */
  mailSinceOffsetMs: 24 * 60 * 60 * 1000,
  /** Число попыток удалить письма по IMAP. */
  mailDeleteAttempts: 3,
  routes: { login: '/account/login', portal: '/wp/', employeeList: '/wp/adminEmployee/list' },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  employeeListRequest: { path: '/api/admin/adminEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/admin/adminEmployee/invite', method: 'POST' },
  deleteEmployeeRequest: { pathPrefix: '/api/admin/adminEmployee/', method: 'DELETE' },
  params: { query: 'query' },
  /** Заголовки столбцов списка "Manage Support Personnel" ("Phone" кейса — "Contact phone"). */
  columns: {
    name: "Employee's Name",
    email: 'Email',
    status: 'Status',
    phone: 'Contact phone',
    registered: 'Registered',
  },
  texts: {
    /** Пустое значение ячейки. */
    empty: /^\s*—\s*$/,
    logIn: 'Log in',
    full: /^\s*Full\s*$/,
    sendInvitation: 'Send invitation',
    deleteEmployee: 'Delete employee',
    employeeSearch: 'Search by name, email',
    deleteModalTitle: /Delete this employee\?/i,
    deleteConfirm: /^\s*Delete\s*$/,
    pending: /^\s*Pending\s*$/,
  },
  /** Пункт Expected results; номер пункта входит в название шага проверки. */
  expected: {
    columns:
      '1.1 "Employee\'s Name", "Phone" и "Registered" отображаются как "—"; заполнены "Email" и "Status" ("Pending"); столбец "Type" (уровень доступа из приглашения) в проверку не входит.',
  },
};
