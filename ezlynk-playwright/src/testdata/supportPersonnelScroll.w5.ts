import { createRunEmail, readRunTag } from './runData.w5.js';

const CASE_ID = 'AA-901196-001';

/** Число сотрудников поддержки кейса: больше, чем строк в окне (~8) и в одной порции списка (15). */
const EMPLOYEE_COUNT = 18;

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

/** Сотрудник поддержки кейса: номер и Email приглашения. */
export type ScrollInvitee = { number: number; email: string };

/**
 * Строит 18 сотрудников поддержки кейса. Метка прогона одна на воркер, поэтому в адрес входит номер
 * повтора. Адреса — {{MAIL_LOCAL}}+aa901196-NN-r<повтор>-<метка прогона> на домене ящика IMAP;
 * номер двузначный, поэтому порядок по Email совпадает с порядком номеров.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Сотрудники 1–18.
 */
function buildInvitees(attempt: number): ScrollInvitee[] {
  return Array.from({ length: EMPLOYEE_COUNT }, (_, index) => {
    const number = index + 1;
    return {
      number,
      email: createRunEmail(`aa901196-${String(number).padStart(2, '0')}-r${attempt}`),
    };
  });
}

/**
 * Строит запрос поиска "Search by name, email", который находит только сотрудников этого повтора:
 * часть Email "-r<повтор>-<метка прогона>".
 * @param attempt — Номер повтора теста.
 * @returns Текст поиска.
 */
function buildSearchQuery(attempt: number): string {
  return `-r${attempt}-${readRunTag()}`;
}

/** Данные кейса AA-901196-001: прокрутка списка "Manage Support Personnel". */
export const SUPPORT_PERSONNEL_SCROLL = {
  caseId: CASE_ID,
  title: 'Прокрутка списка сотрудников не теряет, не дублирует и не переставляет записи',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Список "Manage Support Personnel" общий и меняется параллельными прогонами: тест приглашает 18 своих ' +
          'сотрудников поддержки (MAIL_IMAP_USER +aa901196-NN-r<повтор>-<метка>), фильтрует список поиском ' +
          'по своей метке и сортирует по Email (у Pending имя "—").',
      },
    ],
  },
  readEnv,
  buildInvitees,
  buildSearchQuery,
  employeeCount: EMPLOYEE_COUNT,
  /** Окно браузера: в нём помещается ~8 строк списка. */
  viewport: { width: 1366, height: 768 },
  /** Таймаут теста: 18 приглашений, шаг, 18 удалений и очистка ящика. */
  testTimeoutMs: 1_800_000,
  pageLoadTimeoutMs: 60_000,
  /** Ответ POST приглашения иногда приходит дольше 15 с. */
  inviteResponseTimeoutMs: 120_000,
  /** Число попыток открыть список в Cleanup (стенд временно не отвечает). */
  cleanupOpenAttempts: 3,
  /** Ожидание писем-приглашений в Cleanup перед удалением. */
  cleanupMailWaitMs: 120_000,
  cleanupMailPollMs: 10_000,
  /** Шаг прокрутки колесом мыши и предел числа прокруток. */
  wheelStepPx: 400,
  maxWheelSteps: 30,
  /** Задержка app-button (300 мс) с запасом 100 мс. */
  buttonClickDelayMs: 400,
  /** Запас по дате поиска писем-приглашений до начала прогона. */
  mailSinceOffsetMs: 24 * 60 * 60 * 1000,
  /** Число попыток удалить письма по IMAP. */
  mailDeleteAttempts: 3,
  routes: { login: '/account/login', portal: '/wp/', employeeList: '/wp/adminEmployee/list' },
  /** Сортировка списка кейса: по Email по возрастанию. */
  listSort: { sortBy: 'email', sortDir: 'asc' },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  employeeListRequest: { path: '/api/admin/adminEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/admin/adminEmployee/invite', method: 'POST' },
  deleteEmployeeRequest: { pathPrefix: '/api/admin/adminEmployee/', method: 'DELETE' },
  params: { query: 'query', sortBy: 'sortBy', sortDir: 'sortDir' },
  texts: {
    logIn: 'Log in',
    full: /^\s*Full\s*$/,
    sendInvitation: 'Send invitation',
    deleteEmployee: 'Delete employee',
    employeeSearch: 'Search by name, email',
    deleteModalTitle: /Delete this employee\?/i,
    deleteConfirm: /^\s*Delete\s*$/,
  },
  /** Пункт Expected results; номер пункта входит в название шага проверки (он же — в uiExpectedResults.json). */
  expected:
    '1.1 Видимая часть списка меняется; существующие записи не пропадают, не дублируются и не меняют порядок.',
};
