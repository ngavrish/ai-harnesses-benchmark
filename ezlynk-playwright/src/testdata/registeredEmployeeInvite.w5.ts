import { createRunEmail } from './runData.w5.js';

const CASE_ID = 'AA-900805-001';

/**
 * Строит Email эмплои кейса для повтора теста: {{MAIL_LOCAL}}+aa900805-emp на домене ящика IMAP
 * с номером повтора и меткой прогона (метка одна на воркер, повторы должны получать новый адрес).
 * @param attempt — Номер повтора теста (repeatEachIndex + retry * 100).
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(`aa900805-emp-r${attempt}`);
}

/**
 * Данные кейса AA-900805-001: приглашение на Email зарегистрированного эмплои текущей компании
 * отклоняется ошибкой валидации, письмо не отправляется.
 */
export const REGISTERED_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  title:
    'Приглашение на Email зарегистрированного эмплои текущей компании отклоняется ошибкой валидации, письмо не отправляется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои {{MAIL_LOCAL}}+aa900805-emp@{{MAIL_DOMAIN}} на стенде нет, а письма стенда на MAIL_DOMAIN ' +
          'не приходят в ящик IMAP, поэтому Preconditions создают своего Active эмплои техника A на адресе ' +
          'MAIL_IMAP_USER с меткой +aa900805-emp-r<повтор>-<метка прогона> (приглашение и регистрация по письму).',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение, письмо, регистрация эмплои, шаги, ожидание письма и Cleanup. */
  testTimeoutMs: 900_000,
  /** POST приглашения иногда отвечает дольше 30 с. */
  inviteResponseTimeoutMs: 120_000,
  /** Ожидание статуса "Active" у эмплои после регистрации по письму. */
  activeStatusTimeoutMs: 90_000,
  invitee: {
    firstName: 'AA-900805',
    lastName: 'employee',
  },
  statusActive: 'Active',
  /** Число попыток чтения ящика IMAP при сетевом сбое. */
  imapReadAttempts: 5,
  texts: {
    modalOk: /^\s*OK\s*$/,
    modalCancel: /^\s*Cancel\s*$/,
    /** Пункт удаления меню 3dot: "Delete invite" у ожидающего, "Delete employee" у активного эмплои. */
    deleteEmployee: /^\s*Delete (invite|employee)\s*$/,
    /** Подсказка ошибки валидации поля "Email" (наблюдается на стенде). */
    emailTaken: /already taken/i,
    /** Класс поля с ошибкой валидации. */
    fieldErrorClass: /\bwith-error\b/,
  },
  params: { skip: 'skip', take: 'take', query: 'query' },
  /** Ожидание письма о регистрации после отклонённого приглашения (пункт 3.2). */
  noMail: {
    waitMs: 120_000,
    pollIntervalMs: 10_000,
    /** Признак письма о регистрации эмплои: ссылка "Complete registration" или приглашение присоединиться. */
    registrationText: /complete\s+registration|invited to join/i,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (3.2 — в uiExpectedResults.json). */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    validationError: '3.1 Отображается ошибка валидации.',
  },
};
