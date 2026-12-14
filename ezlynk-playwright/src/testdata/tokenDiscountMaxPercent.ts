const CASE_ID = 'AA-901351-001';

/** Данные кейса AA-901351-001: из нескольких подходящих скидок применяется наибольший процент. */
export const TOKEN_DISCOUNT_MAX_PERCENT = {
  caseId: CASE_ID,
  title: 'При нескольких подходящих скидках применяется наибольший процент',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Добавляемые скидки шагов 1 и 2: порог токенов и процент. */
  firstDiscount: { tokenAmount: 3, percentOff: 20 },
  secondDiscount: { tokenAmount: 6, percentOff: 5 },
  /** Количество токенов для расчёта в окне "1. ADD TOKENS". */
  tokensToAdd: 9,
  /** Subtotal для 9 токенов по $20.00 и 20% от него. */
  subtotal: '$180.00',
  discountAmount: '$36.00',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    firstDiscountRow:
      '1.1 В таблице "DISCOUNT SYSTEM" появляется строка с порогом 3 токена и скидкой 20%.',
    secondDiscountRow:
      '2.1 В таблице "DISCOUNT SYSTEM" появляется строка с порогом 6 токенов и скидкой 5%.',
    maxPercentApplied:
      '5.1 "Discount" отображает денежную сумму, равную 20% от "Subtotal": применяется наибольший из двух подходящих процентов.',
  },
};
