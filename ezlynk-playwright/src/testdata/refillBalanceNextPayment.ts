const CASE_ID = 'AA-901030-001';

/**
 * Данные кейса AA-901030-001: "Next" в окне "1. ADD TOKENS" открывает окно
 * "2. SPECIFY PAYMENT INFO". Тест ничего не создаёт и общие данные стенда не меняет.
 */
export const REFILL_BALANCE_NEXT_PAYMENT = {
  caseId: CASE_ID,
  title: '"Next" в окне "1. ADD TOKENS" открывает окно "2. SPECIFY PAYMENT INFO"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Данные кейса: значение "Tokens to add". */
  tokensToAdd: 10,
  nextButton: 'Next',
  paymentInfoTitle: '2. SPECIFY PAYMENT INFO',
  /** Пароль проверяет сервер: окно "1. ADD TOKENS" на медленном стенде открывается дольше обычного. */
  addTokensTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    paymentInfoWindow: '1.1 Открывается окно "2. SPECIFY PAYMENT INFO".',
  },
};
