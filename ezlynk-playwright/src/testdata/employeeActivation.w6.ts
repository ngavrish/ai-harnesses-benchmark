import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900801-001';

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
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900801-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а зарегистрированный логин
 * повторно по ссылке приглашения не регистрируется.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900801-emp-r${attempt}` : 'aa900801-emp');
}

/** Данные кейса AA-900801-001: эмплои со статусом "Not active" получает статус "Active". */
export const EMPLOYEE_ACTIVATION = {
  caseId: CASE_ID,
  title: 'Эмплои со статусом "Not active" получает статус "Active" и остаётся в списке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900801-emp-<метка прогона>; строка эмплои находится ' +
          'поиском "Search by name, email" по своему адресу (список "Manage Employees" постраничный).',
      },
    ],
  },
  readEnv,
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение с письмом, приём приглашения, шаги и Cleanup. */
  testTimeoutMs: 720_000,
  /** Ожидание загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  /** Сохранение статуса из списка "Status": PUT ?id=&version=&status=. */
  statusRequest: { path: '/api/companyEmployee/status', method: 'PUT' },
  /** Параметр поиска в запросе списка эмплои. */
  searchParam: 'query',
  /** Значения статуса в ответе списка и в списке "Status". */
  statuses: {
    active: 'Active',
    notActive: 'Not active',
    pending: 'Pending',
  },
  invitee: {
    firstName: 'AA-900801',
    lastName: 'inactive',
  },
  texts: {
    activeStatus: /^\s*Active\s*$/,
    deleteEmployee: /^\s*Delete (employee|invite)\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    statusActive: '1.1 В строке эмплои отображается статус "Active".',
    rowListed: '3.1 Строка эмплои остаётся в списке.',
  },
};
