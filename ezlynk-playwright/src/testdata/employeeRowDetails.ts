import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900794-001';

/**
 * Строит Email эмплои кейса: {{MAIL_LOCAL}}+<метка>[-rN]-<метка прогона> на домене ящика IMAP.
 * Номер повтора нужен потому, что метка прогона одна на воркер, а зарегистрированный логин
 * повторно по ссылке приглашения не регистрируется.
 * @param tag Метка эмплои кейса (aa900794-emp или aa900794-emp2).
 * @param attempt Номер повтора теста (repeatEachIndex + retry * 100), начиная с 0.
 * @returns Адрес эмплои с меткой прогона.
 */
function buildEmployeeEmail(tag: string, attempt: number): string {
  return createRunEmail(attempt > 0 ? `${tag}-r${attempt}` : tag);
}

/** Данные кейса AA-900794-001: строки эмплои "Active" и "Not active" в "Manage Employees". */
export const EMPLOYEE_ROW_DETAILS = {
  caseId: CASE_ID,
  title:
    'У эмплои со статусами "Active" и "Not active" отображаются имя, телефон, Email, дата регистрации и статус',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Эмплои кейса создаются на адресах MAIL_IMAP_USER с метками +aa900794-emp / +aa900794-emp2 ' +
          'и меткой прогона; строки находятся поиском "Search by name, email" по своему адресу ' +
          '(список "Manage Employees" общий и постраничный). Колонка "Phone" на стенде называется "Contact phone".',
      },
    ],
  },
  buildEmployeeEmail,
  /** Таймаут теста: вход, два приглашения с письмами, регистрация, шаги и Cleanup. */
  testTimeoutMs: 900_000,
  statuses: {
    active: 'Active',
    notActive: 'Not active',
  },
  /** Эмплои кейса: метка адреса и "Last name" (First name у обоих — AA-900794). */
  employees: {
    active: { tag: 'aa900794-emp', lastName: 'active' },
    inactive: { tag: 'aa900794-emp2', lastName: 'inactive' },
  },
  firstName: 'AA-900794',
  /** Заголовки колонок таблицы; телефон и дата регистрации проверяются по индексу колонки. */
  columns: {
    name: /^\s*Employee's Name\s*$/,
    email: /^\s*Email\s*$/,
    status: /^\s*Status\s*$/,
    phone: /phone/i,
    registered: /^\s*Registered\s*$/,
  },
  columnIndex: { phone: 3, registered: 4 },
  /** Пустой телефон в строке. */
  emptyPhone: /^\s*—\s*$/,
  /** Формат даты и времени регистрации в строке: M/D/YY h:mm AM|PM. */
  registeredFormat: /^\s*\d{1,2}\/\d{1,2}\/\d{2}\s+\d{1,2}:\d{2}\s+[AP]M\s*$/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    activeRow:
      '1.1 Для эмплои со статусом "Active" в строке отображаются имя, Email, статус "Active", телефон "—" и дата регистрации.',
    notActiveRow:
      '3.1 Для эмплои со статусом "Not active" в строке отображаются имя, Email, статус "Not active", телефон "—" и дата регистрации.',
  },
};
