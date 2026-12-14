import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900814-001';

/**
 * Строит Email приглашаемого для повтора теста: {{MAIL_LOCAL}}+aa900814-emp на домене ящика IMAP
 * с номером повтора и меткой прогона (метка одна на воркер, повторы должны получать новый адрес).
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Адрес приглашаемого с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(`aa900814-emp-r${attempt}`);
}

/** Данные кейса AA-900814-001: повторное приглашение на тот же Email отклоняется ошибкой валидации. */
export const EMPLOYEE_REINVITE_VALIDATION = {
  caseId: CASE_ID,
  title:
    'Повторное приглашение на тот же Email через окно "INVITE EMPLOYEE" отклоняется ошибкой валидации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому приглашаемый берётся на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900814-emp-r<повтор>-<метка прогона>.',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, первое приглашение (бывает дольше 30 с), шаги и Cleanup. */
  testTimeoutMs: 360_000,
  /** POST приглашения иногда отвечает дольше 30 с (клиент показывает "REQUEST NOT COMPLETED"). */
  inviteResponseTimeoutMs: 120_000,
  invitee: {
    firstName: 'AA-900814',
    lastName: 'employee',
  },
  texts: {
    modalOk: /^\s*OK\s*$/,
    modalCancel: /^\s*Cancel\s*$/,
  },
  params: { skip: 'skip', take: 'take', query: 'query' },
  /** Пункты Expected results; номер пункта входит в название шага проверки (3.1 — в uiExpectedResults.json). */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
  },
};
