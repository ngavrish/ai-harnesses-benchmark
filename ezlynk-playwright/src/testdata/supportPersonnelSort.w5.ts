import { createRunEmail, createRunName, readRunTag } from './runData.w5.js';

const CASE_ID = 'AA-901197-001';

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

/** Ключ сотрудника поддержки кейса. */
export type SupportKey = 'e1' | 'e2' | 'e3';

/** Столбец списка, по которому сортирует шаг кейса. */
export type SortColumnKey = 'name' | 'email' | 'status' | 'registered';

/** Сотрудник поддержки кейса: адрес, имя при регистрации и итоговый статус. */
export type SupportInvitee = {
  key: SupportKey;
  email: string;
  name: string;
  status: string;
};

const STATUSES = { active: 'Active', notActive: 'Not active' };

/**
 * Строит сотрудников поддержки кейса для повтора теста. Метка прогона одна на воркер, поэтому
 * в адрес и имя входит номер повтора. Имена, Email, статусы и порядок регистрации подобраны так,
 * чтобы порядок строк менялся на каждом шаге (см. specs/108-support-personnel-sort/data-model.md).
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Сотрудники e1, e2, e3.
 */
function buildInvitees(attempt: number): SupportInvitee[] {
  return (
    [
      ['e1', 'B', STATUSES.active],
      ['e2', 'C', STATUSES.notActive],
      ['e3', 'A', STATUSES.active],
    ] as const
  ).map(([key, letter, status]) => ({
    key,
    email: createRunEmail(`aa901197-${key}-r${attempt}`),
    name: createRunName(`AA-901197 ${letter} r${attempt}`),
    status,
  }));
}

/**
 * Строит запрос поиска "Search by name, email", который находит только сотрудников этого повтора:
 * хвост имени "r<повтор> <метка прогона>".
 * @param attempt — Номер повтора теста.
 * @returns Текст поиска.
 */
function buildSearchQuery(attempt: number): string {
  return `r${attempt} ${readRunTag()}`;
}

/** Данные кейса AA-901197-001: сортировка списка "Manage Support Personnel". */
export const SUPPORT_PERSONNEL_SORT = {
  caseId: CASE_ID,
  title: 'Список сотрудников сортируется по "Employee\'s Name", "Email", "Status" и "Registered"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Список "Manage Support Personnel" общий: тест создаёт трёх своих сотрудников поддержки ' +
          '(MAIL_IMAP_USER +aa901197-eN-r<повтор>-<метка>, имена "AA-901197 A/B/C r<повтор> <метка>", ' +
          'один "Not active"), устанавливает "Show not active" и фильтрует список поиском по своей метке.',
      },
    ],
  },
  readEnv,
  buildInvitees,
  buildSearchQuery,
  /** Порядок приёма приглашений (даты "Registered"). */
  registrationOrder: ['e2', 'e3', 'e1'] as SupportKey[],
  /** Таймаут теста: три приглашения с письмами IMAP и регистрацией, шаги и Cleanup. */
  testTimeoutMs: 1_500_000,
  pageLoadTimeoutMs: 60_000,
  /** Ответ приглашения бывает дольше лимита метода waitForResponse (15 с). */
  inviteResponseTimeoutMs: 120_000,
  /** Задержка app-button (300 мс) с запасом 100 мс. */
  buttonClickDelayMs: 400,
  /** Повторы удаления своих сотрудников в Cleanup (стенд временно перестаёт отвечать). */
  cleanupOpenAttempts: 3,
  /** Предельное число юридических документов мастера после "Proceed". */
  maxLegalDocuments: 4,
  routes: { login: '/account/login', portal: '/wp/', employeeList: '/wp/adminEmployee/list' },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  employeeListRequest: { path: '/api/admin/adminEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/admin/adminEmployee/invite', method: 'POST' },
  deleteEmployeeRequest: { pathPrefix: '/api/admin/adminEmployee/', method: 'DELETE' },
  inviteMail: {
    /** Текст ссылки письма-приглашения, ведущей на завершение регистрации. */
    button: /complete|confirm|regist|accept|join/i,
    /** Запасной признак ссылки приглашения в адресе. */
    href: /confirmEmail/i,
    /** Ожидание письма: до 5 минут. */
    waitMs: 300_000,
    pollIntervalMs: 10_000,
    /** Запас по дате поиска писем до начала прогона. */
    sinceOffsetMs: 24 * 60 * 60 * 1000,
    /** Число попыток удаления писем (сбой IMAP случается). */
    deleteAttempts: 3,
  },
  texts: {
    logIn: 'Log in',
    proceed: /^\s*Proceed\s*$/,
    full: /^\s*Full\s*$/,
    sendInvitation: 'Send invitation',
    deleteEmployee: 'Delete employee',
    employeeSearch: 'Search by name, email',
    deleteModalTitle: /Delete this employee\?/i,
    deleteConfirm: /^\s*Delete\s*$/,
    completed: /You.ve successfully completed the registration/i,
  },
  /** PUT /api/admin/adminEmployee/{id}/status. */
  statusRequest: { pathPattern: /^\/api\/admin\/adminEmployee\/\d+\/status$/i, method: 'PUT' },
  params: { query: 'query', sortBy: 'sortBy', sortDir: 'sortDir' },
  statuses: STATUSES,
  /** Столбцы шагов 1–4: подпись заголовка и значение sortBy в запросе списка. */
  columns: {
    name: { key: 'name', title: "Employee's Name", sortBy: 'name' },
    email: { key: 'email', title: 'Email', sortBy: 'email' },
    status: { key: 'status', title: 'Status', sortBy: 'status' },
    registered: { key: 'registered', title: 'Registered', sortBy: 'registered' },
  } as const,
  /** Исходная сортировка списка (Preconditions и Cleanup). */
  initialSort: { sortBy: 'name', sortDir: 'asc' },
  /**
   * Ожидаемый порядок строк кейса по возрастанию (по убыванию — обратный). Для "Status" — последовательность
   * статусов (порядок двух "Active" между собой не задан); для остальных — ключи сотрудников.
   */
  expectedAsc: {
    name: ['e3', 'e1', 'e2'],
    email: ['e1', 'e2', 'e3'],
    status: [STATUSES.active, STATUSES.active, STATUSES.notActive],
    registered: ['e2', 'e3', 'e1'],
  } as Record<SortColumnKey, string[]>,
  directions: { asc: 'asc', desc: 'desc' },
  /** Пункты Expected results; номер пункта входит в название шага проверки (4.1 — в uiExpectedResults.json). */
  expected: {
    nameSort: '1.1 Строки упорядочены по "Employee\'s Name" в выбранном направлении.',
    emailSort: '2.1 Строки упорядочены по "Email" в выбранном направлении.',
    statusSort: '3.1 Строки упорядочены по "Status" в выбранном направлении.',
  },
};
