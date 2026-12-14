const CASE_ID = 'AA-900803-001';

/** Данные кейса AA-900803-001: кнопка "Invite employee" открывает окно "INVITE EMPLOYEE". */
export const EMPLOYEE_INVITE_MODAL = {
  caseId: CASE_ID,
  title: 'Кнопка "Invite employee" открывает форму приглашения эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Таймаут теста: вход, переход в "Manage Employees" и открытие окна. */
  testTimeoutMs: 180_000,
  texts: {
    firstNameLabel: 'First name',
    lastNameLabel: 'Last name',
    emailLabel: 'Email',
    cancel: /^\s*Cancel\s*$/i,
  },
  /** Пункт Expected results; номер пункта входит в название шага проверки. */
  expected: {
    inviteModalOpened:
      '1.1 Открывается модальное окно "INVITE EMPLOYEE" с полями "First name", "Last name", "Email" и кнопками "Cancel" и "Send invitation".',
  },
};
