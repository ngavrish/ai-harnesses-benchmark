const CASE_ID = 'AA-900804-001';

/**
 * Данные кейса AA-900804-001: приглашение на Email текущего техника отклоняется ошибкой валидации,
 * письмо не отправляется.
 */
export const OWN_EMAIL_EMPLOYEE_INVITE = {
  caseId: CASE_ID,
  title:
    'Приглашение на Email текущего техника отклоняется ошибкой валидации, письмо не отправляется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Переменная окружения с Email текущего техника A ({{TECH_A_EMAIL}}). */
  technicianEmailEnv: 'TECH_A_EMAIL',
  /** Таймаут теста: вход, шаги, ожидание письма (120 с) и Cleanup. */
  testTimeoutMs: 480_000,
  /** POST приглашения иногда отвечает дольше 30 с. */
  inviteResponseTimeoutMs: 120_000,
  invitee: {
    firstName: 'AA-900804',
    lastName: 'employee',
  },
  /** Число попыток чтения ящика IMAP при сетевом сбое (подготовка). */
  imapReadAttempts: 5,
  texts: {
    modalOk: /^\s*OK\s*$/,
    modalCancel: /^\s*Cancel\s*$/,
    /** Пункт удаления меню 3dot: "Delete invite" у ожидающего, "Delete employee" у активного эмплои. */
    deleteEmployee: /^\s*Delete (invite|employee)\s*$/,
    /** Подсказка ошибки валидации поля "Email": любой непустой текст. */
    anyErrorText: /\S/,
    /** Класс поля с ошибкой валидации. */
    fieldErrorClass: /\bwith-error\b/,
  },
  /** Параметр поиска в запросе списка эмплои, который приложение отправляет из "Search by name, email". */
  params: { query: 'query' },
  /** Ожидание письма о регистрации после отклонённого приглашения (пункт 3.2). */
  noMail: {
    waitMs: 120_000,
    pollIntervalMs: 10_000,
    /** Тема письма о регистрации эмплои ("You were invited to join …"), проверяется по заголовкам. */
    subjectPattern: /invit|regist/i,
    /** Признак письма о регистрации эмплои в теме или тексте. */
    registrationText: /complete\s+registration|invited to join/i,
    /** Критерий IMAP SINCE — по дате, поэтому письма ищутся за сутки до шага 1. */
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (3.2 — в uiExpectedResults.json). */
  expected: {
    inviteModalOpened: '1.1 Открывается модальное окно "INVITE EMPLOYEE".',
    validationError: '3.1 Отображается ошибка валидации.',
  },
};
