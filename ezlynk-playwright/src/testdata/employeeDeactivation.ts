import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900800-001';

/**
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+aa900800-emp[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а зарегистрированный логин
 * повторно по ссылке приглашения не регистрируется.
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt > 0 ? `aa900800-emp-r${attempt}` : 'aa900800-emp');
}

/** Данные кейса AA-900800-001: эмплои со статусом "Active" получает статус "Not active". */
export const EMPLOYEE_DEACTIVATION = {
  caseId: CASE_ID,
  title:
    'Эмплои со статусом "Active" получает статус "Not active" и после обновления страницы скрывается из списка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому эмплои кейса создаётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900800-emp-<метка прогона>; строка эмплои находится ' +
          'поиском "Search by name, email" по своему адресу (список "Manage Employees" постраничный).',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение с письмом, приём приглашения, шаги и Cleanup. */
  testTimeoutMs: 720_000,
  /** Значения статуса в ответе списка и в списке "Status". */
  statuses: {
    active: 'Active',
    notActive: 'Not active',
  },
  invitee: {
    firstName: 'AA-900800',
    lastName: 'active',
  },
  texts: {
    activeStatus: /^\s*Active\s*$/,
    notActiveStatus: /^\s*Not active\s*$/,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    statusNotActive: '1.1 В строке эмплои отображается статус "Not active".',
    rowHidden:
      '2.1 После обновления страницы эмплои отсутствует в списке, так как "Show not active" снят.',
  },
};
