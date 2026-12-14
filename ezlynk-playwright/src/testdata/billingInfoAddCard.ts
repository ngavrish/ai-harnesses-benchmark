const CASE_ID = 'AA-901038-001';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Данные кейса AA-901038-001: "Add new card" после подтверждения пароля открывает "ADD NEW CARD".
 * Тест ничего не создаёт: окно закрывается без сохранения, карта не привязывается.
 */
export const BILLING_INFO_ADD_CARD = {
  caseId: CASE_ID,
  title: '"Add new card" после подтверждения пароля открывает окно "ADD NEW CARD"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пароль окна "CONFIRMATION" {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  confirmButton: 'Confirm',
  /** Видимый заголовок окна (в DOM "Add new card", верхний регистр задаёт CSS). */
  addCardModalTitle: 'ADD NEW CARD',
  modalTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    addCardModal: '3.1 Открывается окно "ADD NEW CARD".',
  },
};
