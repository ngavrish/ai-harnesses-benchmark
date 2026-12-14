const CASE_ID = 'AA-901350-001';

/**
 * Данные кейса AA-901350-001: удалённая скидка отсутствует в таблице и не участвует в расчёте.
 * Таблица скидок общая для стенда — тест помечен @serial, Cleanup сверяет её со снимком.
 */
export const TOKEN_DISCOUNT_DELETE = {
  caseId: CASE_ID,
  title: 'Удалённая скидка отсутствует в таблице и не участвует в расчёте покупки токенов @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Заголовок и текст окна подтверждения удаления скидки 7 — 12%. */
  deleteModal: {
    title: 'DELETE THIS DISCOUNT?',
    text: 'Delete 12% discount for purchasing more than 7 tokens?',
    confirmButton: 'Delete',
  },
  /** Количество токенов для расчёта в окне "1. ADD TOKENS". */
  tokensToAdd: 9,
  subtotal: '$180.00',
  discountAmount: '$0.00',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    discountDeleted: '3.1 Строка скидки 7 — 12% отсутствует в таблице "DISCOUNT SYSTEM".',
    purchaseCalculation:
      '6.1 "Discount" отображает $0.00: удалённая скидка не применяется к введённым 9 токенам ("Subtotal" — $180.00).',
  },
};
