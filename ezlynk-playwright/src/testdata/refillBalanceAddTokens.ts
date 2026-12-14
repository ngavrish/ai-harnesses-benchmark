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

const CASE_ID = 'AA-901025-001';

/**
 * Данные кейса AA-901025-001: "Refill balance" после подтверждения пароля открывает окно
 * "1. ADD TOKENS". Тест ничего не создаёт и общие данные стенда не меняет.
 */
export const REFILL_BALANCE_ADD_TOKENS = {
  caseId: CASE_ID,
  title: '"Refill balance" после подтверждения пароля открывает окно "1. ADD TOKENS"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пароль окна "CONFIRMATION" ({{TEST_PASSWORD}}). */
  get confirmationPassword() {
    return readRequiredEnv('TEST_PASSWORD');
  },
  refillBalanceItem: 'Refill balance',
  confirmationTitle: 'CONFIRMATION',
  passwordPlaceholder: 'Enter password',
  confirmButton: 'Confirm',
  addTokensTitle: '1. ADD TOKENS',
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    refillBalanceMenu: '1.1 Открывается меню с опцией "Refill balance".',
    addTokensWindow: '4.1 Открывается окно "1. ADD TOKENS".',
  },
};
