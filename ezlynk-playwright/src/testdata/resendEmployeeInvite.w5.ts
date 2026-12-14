import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900813-001';

/**
 * Строит Email приглашаемого кейса для повтора теста: {{MAIL_LOCAL}}+aa900813-emp на домене ящика IMAP
 * с номером повтора и меткой прогона (метка одна на воркер, повторы должны получать новый адрес).
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Адрес приглашаемого с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(`aa900813-emp-r${attempt}`);
}

/**
 * Данные кейса AA-900813-001: "Resend invite" у Pending приглашения отправляет повторное
 * письмо-приглашение на тот же адрес.
 */
export const RESEND_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  title: '"Resend invite" отправляет повторное письмо-приглашение на тот же адрес',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому Preconditions создают Pending ' +
          'приглашение техника A на адресе MAIL_IMAP_USER с меткой +aa900813-emp-r<повтор>-<метка прогона>.',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение, первое письмо, повторная отправка, второе письмо и Cleanup. */
  testTimeoutMs: 900_000,
  /** POST приглашения иногда отвечает дольше 30 с. */
  inviteResponseTimeoutMs: 120_000,
  /** Ответ повторной отправки приглашения. */
  resendResponseTimeoutMs: 120_000,
  invitee: {
    firstName: 'AA-900813',
    lastName: 'pending',
  },
  statusPending: 'Pending',
  /** POST повторной отправки: путь заканчивается идентификатором строки эмплои. */
  resendRequest: {
    pathPrefix: '/api/company-employee/operation/invite-resend/',
    method: 'POST',
  },
  texts: {
    resendInvite: /^\s*Resend invite\s*$/,
  },
  /** Ожидание второго письма-приглашения (доставка в Gmail иногда дольше 3 минут). */
  secondMail: {
    waitMs: 300_000,
    pollIntervalMs: 10_000,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (3.1 — в uiExpectedResults.json). */
  expected: {
    resendOptionShown: '1.1 Открывается дропдаун с опцией "Resend invite".',
    resendAccepted: '2.1 Повторная отправка принята для того же адреса.',
  },
};
