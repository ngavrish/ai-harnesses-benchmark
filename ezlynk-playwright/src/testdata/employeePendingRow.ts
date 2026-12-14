import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900795-001';

/**
 * Строит Email Pending эмплои: {{MAIL_LOCAL}}+aa900795-emp на домене ящика IMAP с меткой прогона;
 * номер попытки (повтор/ретрай в том же воркере) делает адрес новым, иначе стенд ответит "This email is already taken".
 * @param attempt — Номер попытки: repeatEachIndex + retry * 100.
 * @returns Адрес приглашаемого с меткой прогона.
 */
function buildEmployeeEmail(attempt: number): string {
  return createRunEmail(attempt ? `aa900795-emp-r${attempt}` : 'aa900795-emp');
}

/** Данные кейса AA-900795-001: у Pending эмплои отображаются все поля, имя и телефон пусты. */
export const EMPLOYEE_PENDING_ROW = {
  caseId: CASE_ID,
  title: 'У Pending эмплои отображаются все поля, имя и телефон пусты',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому Pending эмплои приглашается ' +
          'на адрес MAIL_IMAP_USER с меткой +aa900795-emp-<метка прогона>.',
      },
      {
        type: 'customer-answer',
        description:
          'F.32/F.45: имя обязательно при приглашении и отображается у Pending эмплои; ' +
          'телефон пуст ("—").',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, приглашение (ответ бывает дольше 30 с), поиск и Cleanup с письмом. */
  testTimeoutMs: 420_000,
  /** Ожидание ответа на приглашение: окно закрывается либо показывает "REQUEST NOT COMPLETED". */
  inviteResponseTimeoutMs: 120_000,
  /** Ожидание строки после поиска: приглашение после "REQUEST NOT COMPLETED" дописывается позже. */
  rowSearchTimeoutMs: 90_000,
  invitee: {
    firstName: 'AA-900795',
    lastName: 'pending',
    /** Имя в строке "Employee's Name": "First name" и "Last name" через пробел. */
    fullName: 'AA-900795 pending',
  },
  /** Колонки таблицы "Manage Employees" с данными эмплои. */
  columns: ["Employee's Name", 'Email', 'Status', 'Contact phone', 'Registered'],
  columnNames: { name: "Employee's Name", phone: 'Contact phone' },
  /** Пустое значение ячейки на стенде. */
  emptyValue: '—',
  pendingStatus: 'Pending',
  texts: {
    requestFailedTitle: 'REQUEST NOT COMPLETED',
    ok: /^\s*OK\s*$/,
    cancel: /^\s*Cancel\s*$/,
  },
  inviteMail: {
    /** Сколько ждать письмо-приглашение в Cleanup, прежде чем удалять найденное. */
    waitMs: 90_000,
    pollIntervalMs: 10_000,
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    allFieldsShown: '1.1 В строке отображаются все поля.',
    nameAndPhone:
      '1.2 Поля имени и телефона пусты (ответ F.32/F.45: имя — из приглашения, телефон — "—").',
  },
};
