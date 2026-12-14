import { EMPLOYEE_INVITE } from './employeeInvite.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900812-001';

/**
 * Строит Email приглашаемого с меткой прогона на домене ящика IMAP: письма стенда на MAIL_DOMAIN
 * не доходят до ящика IMAP, а повторы теста (--repeat-each) в одном воркере получают свой адрес.
 * @param attempt Номер попытки (repeatEachIndex + retry * 100).
 * @returns Адрес вида <ящик>+aa900812-new-r<попытка>-<метка прогона>@<домен ящика>.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(`aa900812-new-r${attempt}`);
}

/** Данные кейса AA-900812-001: приглашение эмплои на незанятый Email отправляет письмо о регистрации. */
export const UNUSED_EMAIL_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  title: 'Приглашение на незанятый Email отправляет письмо о регистрации эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому приглашаемый берётся ' +
          'на адресе MAIL_IMAP_USER с меткой +aa900812-new-r<попытка>-<метка прогона>.',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение, поиск строки и ожидание письма. */
  testTimeoutMs: 540_000,
  /** Ответ POST приглашения на стенде иногда приходит дольше 30 с. */
  inviteResponseTimeoutMs: 120_000,
  /** Ожидание списка эмплои с поиском по Email. */
  searchResponseTimeoutMs: 60_000,
  invitee: EMPLOYEE_INVITE.invitee,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: EMPLOYEE_INVITE.expected,
};
