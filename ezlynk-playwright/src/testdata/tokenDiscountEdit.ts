const CASE_ID = 'AA-901349-001';

/** Данные кейса AA-901349-001: изменённая скидка применяется к покупке токенов техником. */
export const TOKEN_DISCOUNT_EDIT = {
  caseId: CASE_ID,
  title: 'Изменение скидки обновляет её параметры в расчёте покупки токенов техником',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Новые параметры скидки кейса: порог токенов и процент (была 7 — 12%). */
  editedDiscount: { tokenAmount: 4, percentOff: 18 },
  /** Количество токенов для расчёта в окне "1. ADD TOKENS". */
  tokensToAdd: 9,
  subtotal: '$180.00',
  discountAmount: '$32.40',
  editDiscountItem: 'Edit discount',
  editDiscountTitle: 'Edit discount',
  saveButton: 'Save',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    discountEdited:
      '3.1 Та же скидка отображается с новыми значениями: "For Purchasing At Once More Than" — 4, "% Off" — 18%; строки 7 — 12% больше нет, отдельная дополнительная строка не создаётся.',
    purchaseCalculation:
      '6.1 "Discount" отображает денежную сумму, равную 18% от "Subtotal", для введённых 9 токенов.',
  },
};
