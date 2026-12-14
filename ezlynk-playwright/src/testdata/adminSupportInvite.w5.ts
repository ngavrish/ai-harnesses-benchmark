import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-901204-001';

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
 * Строит Email нового пользователя кейса {{MAIL_LOCAL}}+aa901204-r<повтор>-<метка прогона>.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, поэтому адрес строится на домене MAIL_IMAP_USER.
 * @param attempt — Номер повтора теста в воркере (stable повторяет тест в одном процессе).
 * @returns Адрес приглашаемого сотрудника поддержки.
 */
function buildInviteeEmail(attempt: number): string {
  return createRunEmail(`aa901204-r${attempt}`);
}

/** Данные кейса AA-901204-001: приглашение сотрудника поддержки на Email без аккаунтов. */
export const ADMIN_SUPPORT_INVITE = {
  caseId: CASE_ID,
  title:
    'Приглашение отправляется на Email пользователя, который не сотрудник поддержки и не имеет негостевых аккаунтов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому приглашение отправляется на адрес ' +
          'MAIL_IMAP_USER с меткой +aa901204-r<повтор>-<метка прогона>.',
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
  texts: {
    logIn: 'Log in',
    deleteEmployee: 'Delete employee',
    employeeSearch: 'Search by name, email',
    deleteModalTitle: /Delete this employee\?/i,
    /** Заголовок окна: в DOM "Invite support personnel", заглавными — через CSS. */
    modalTitle: 'INVITE SUPPORT PERSONNEL',
    email: /^\s*Email\s*$/,
    access: /^\s*Access\s*$/,
    full: /^\s*Full\s*$/,
    eldOnly: /^\s*ELD-only\s*$/,
    cancel: /^\s*Cancel\s*$/,
    sendInvitation: /^\s*Send invitation\s*$/,
    pending: /^\s*Pending\s*$/,
    deleteConfirm: /^\s*Delete\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    modal:
      '1.1 Отображается окно "INVITE SUPPORT PERSONNEL" с полем "Email", выбором "Access" ("Full", "ELD-only") и кнопками "Cancel" и "Send invitation".',
    pending: '4.1 Приглашение отправлено: сотрудник появляется в списке со статусом "Pending".',
  },
};
