import { createRunEmail, createRunName, readRunTag } from './runData.js';

const CASE_ID = 'AA-900799-001';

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

/** Ключ эмплои кейса: A — "Active", B — "Not active", C — "Pending". */
export type EmployeeKey = 'A' | 'B' | 'C';

/** Эмплои кейса: адрес, имя из приглашения и признак регистрации по письму. */
export type CaseInvitee = {
  key: EmployeeKey;
  email: string;
  firstName: string;
  lastName: string;
  registered: boolean;
};

/**
 * Строит эмплои кейса для повтора теста. Метка прогона одна на воркер, поэтому в адрес и фамилию
 * входит номер повтора: зарегистрированный адрес повторно по ссылке приглашения не регистрируется.
 * Адреса — {{MAIL_LOCAL}}+aa900799-empN на домене ящика IMAP (письма на MAIL_DOMAIN до IMAP не доходят).
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Эмплои A, B, C в порядке регистрации/приглашения.
 */
function buildInvitees(attempt: number): CaseInvitee[] {
  return (
    [
      ['A', 'emp1', true],
      ['B', 'emp2', true],
      ['C', 'emp3', false],
    ] as const
  ).map(([key, tag, registered]) => ({
    key,
    email: createRunEmail(`aa900799-${tag}-r${attempt}`),
    firstName: 'AA-900799',
    lastName: createRunName(`${key} r${attempt}`),
    registered,
  }));
}

/**
 * Строит запрос поиска "Search by name, email", который находит только эмплои кейса этого повтора:
 * хвост фамилии "r<повтор> <метка прогона>".
 * @param attempt — Номер повтора теста.
 * @returns Текст поиска.
 */
function buildSearchQuery(attempt: number): string {
  return `r${attempt} ${readRunTag()}`;
}

/** Данные кейса AA-900799-001: сортировка списка эмплои, строки "Pending" вверху. */
export const EMPLOYEE_LIST_SORT = {
  caseId: CASE_ID,
  title:
    'Список эмплои сортируется по "Employee\'s Name", "Email", "Status" и "Registered", строки "Pending" остаются вверху',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаются с меткой прогона: адреса MAIL_IMAP_USER +aa900799-empN-r<повтор>-<метка>, ' +
          'фамилии "A/B/C r<повтор> <метка>"; список "Manage Employees" техника A постраничный и общий, ' +
          'поэтому он фильтруется поиском "Search by name, email" по своей метке.',
      },
    ],
  },
  readEnv,
  buildInvitees,
  buildSearchQuery,
  /** Таймаут теста: два приглашения с письмами по IMAP и регистрацией, третье приглашение, шаги и Cleanup. */
  testTimeoutMs: 1_200_000,
  pageLoadTimeoutMs: 60_000,
  /** POST приглашения иногда отвечает дольше 30 с (клиент показывает "REQUEST NOT COMPLETED"). */
  inviteResponseTimeoutMs: 120_000,
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  statusRequest: { path: '/api/companyEmployee/status', method: 'PUT' },
  params: { query: 'query', sortBy: 'sortBy', sortDir: 'sortDir' },
  statuses: { active: 'Active', notActive: 'Not active', pending: 'Pending' },
  /** Столбцы шагов 1–4: подпись заголовка и значение sortBy в запросе списка. */
  columns: {
    name: { title: "Employee's Name", sortBy: 'name' },
    email: { title: 'Email', sortBy: 'email' },
    status: { title: 'Status', sortBy: 'status' },
    registered: { title: 'Registered', sortBy: 'registered' },
  },
  /** Исходная сортировка списка (Cleanup возвращает её). */
  initialSort: { sortBy: 'name', sortDir: 'asc' },
  /**
   * Ожидаемый порядок строк кейса для всех столбцов: Pending C вверху; A раньше B по имени ("A" < "B"),
   * по Email (emp1 < emp2), по статусу (Active < Not active) и по дате регистрации (A зарегистрирован первым).
   */
  expectedOrder: {
    asc: ['C Pending', 'A Active', 'B Not active'],
    desc: ['C Pending', 'B Not active', 'A Active'],
  },
  texts: {
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
    modalOk: /^\s*OK\s*$/,
    modalCancel: /^\s*Cancel\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (4.1 — в uiExpectedResults.json). */
  expected: {
    nameSort:
      '1.1 Строки со статусом "Pending" остаются вверху, остальные строки упорядочены по имени в выбранном направлении.',
    emailSort:
      '2.1 Строки со статусом "Pending" остаются вверху, остальные строки упорядочены по Email в выбранном направлении.',
    statusSort:
      '3.1 Строки со статусом "Pending" остаются вверху; по возрастанию строки "Active" идут перед "Not active", по убыванию — наоборот.',
  },
};
