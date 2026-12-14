import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900797-001';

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

/** Данные кейса AA-900797-001: удаление Pending и Active эмплои через окно "DELETE THIS EMPLOYEE?". */
export const EMPLOYEE_DELETE_CONFIRMATION = {
  caseId: CASE_ID,
  title:
    'Удаление Pending и не-Pending эмплои выполняется после подтверждения в окне "DELETE THIS EMPLOYEE?"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, а адрес нельзя зарегистрировать повторно, ' +
          'поэтому эмплои кейса берутся на адресе MAIL_IMAP_USER с метками +aa900797-emp-<метка прогона> ' +
          'и +aa900797-emp2-<метка прогона>.',
      },
    ],
  },
  readEnv,
  /**
   * Строит адрес Pending эмплои ({{MAIL_LOCAL}}+aa900797-emp) с меткой прогона.
   * @returns Адрес Pending эмплои.
   */
  buildPendingEmail: (): string => createRunEmail('aa900797-emp'),
  /**
   * Строит адрес Active эмплои ({{MAIL_LOCAL}}+aa900797-emp2) с меткой прогона.
   * @returns Адрес Active эмплои.
   */
  buildActiveEmail: (): string => createRunEmail('aa900797-emp2'),
  /** "First name" / "Last name" эмплои в окне "INVITE EMPLOYEE". */
  pendingInvitee: { firstName: 'AA-900797', lastName: 'pending' },
  activeInvitee: { firstName: 'AA-900797', lastName: 'active' },
  /** Таймаут теста: два приглашения, письмо по IMAP, приём приглашения, два удаления. */
  testTimeoutMs: 900_000,
  pageLoadTimeoutMs: 60_000,
  /** POST приглашения на стенде иногда идёт дольше 30 с. */
  inviteResponseTimeoutMs: 120_000,
  buttonClickDelayMs: 300,
  employeeListRequest: { path: '/api/companyEmployee/list', method: 'GET' },
  inviteRequest: { path: '/api/company-employee/operation/invite', method: 'POST' },
  deleteEmployeeRequest: { pathPrefix: '/api/companyEmployee/', method: 'DELETE' },
  texts: {
    deleteInvite: /^\s*Delete invite\s*$/,
    deleteEmployee: /^\s*Delete employee\s*$/,
    /** Пункт удаления любого типа строки (для Cleanup). */
    deleteAny: /^\s*Delete (invite|employee)\s*$/,
    /** Заголовок окна; верхний регистр "DELETE THIS EMPLOYEE?" задан стилями. */
    deleteModalTitle: /^\s*delete this employee\?\s*$/i,
    deleteConfirm: /^\s*Delete\s*$/,
    pendingStatus: 'Pending',
    activeStatus: 'Active',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (6.1 — в uiExpectedResults.json). */
  expected: {
    pendingMenu: '1.1 Открывается дропдаун с опцией "Delete invite".',
    pendingModal: '2.1 Открывается модальное окно "DELETE THIS EMPLOYEE?".',
    pendingDeleted: '3.1 Pending эмплои удалён из списка.',
    activeMenu: '4.1 Открывается дропдаун с опцией "Delete employee".',
    activeModal: '5.1 Открывается модальное окно "DELETE THIS EMPLOYEE?".',
    activeDeleted: '6.1 Не-Pending эмплои удалён из списка.',
  },
};
