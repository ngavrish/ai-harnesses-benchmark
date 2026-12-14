const CASE_ID = 'AA-901016-001';

/** Данные кейса AA-901016-001: имя пользователя в "Login Information" изменяется. */
export const LOGIN_INFO_NAME = {
  caseId: CASE_ID,
  /** "Name" — общее состояние учётки TECH_A, поэтому @serial; Cleanup возвращает исходное имя. */
  title: 'Имя пользователя в "Login Information" изменяется @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  testTimeoutMs: 240000,
  saveTimeoutMs: 60000,
  /** Новое имя из текста кейса (атрибут учётки, а не создаваемая сущность). */
  newName: 'AA-901016 name',
  /** Подсказка пустого поля "Name". */
  emptyPlaceholder: 'Enter name',
  /** Запрос сохранения пользователя (имя и фото). */
  saveUserPath: '/api/web-application/user',
  /** Пункт 3.1 — финальная проверка сценария. */
  expected: '3.1 В поле "Name" отображается "AA-901016 name".',
};
