const CASE_ID = 'AA-901028-003';

/**
 * Данные кейса AA-901028-003: пустое поле "Tokens to add" считается нулём в расчёте скидки и стоимости.
 * Данные кейса (цена $20.00, 5% на 50 токенах) готовятся в общей таблице "DISCOUNT SYSTEM", как в
 * AA-901028-001: строка 50 — 25% временно меняется на 50 — 5%, строка 10 — 10% удаляется; Cleanup
 * возвращает обе — тест @serial. Учётные данные и пароль {{TEST_PASSWORD}} — только из окружения.
 */
export const REFILL_BALANCE_EMPTY_TOKENS = {
  caseId: CASE_ID,
  title: 'Пустое поле "Tokens to add" считается нулём в расчёте скидки и стоимости @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Значение "Tokens to add" из Preconditions, которое шаг 1 очищает. */
  initialTokens: 10,
  /** "Subtotal" пустого поля: пересчёт для нуля токенов завершён. */
  emptySubtotal: '$0.00',
  /** "Discount" без скидки для нуля токенов (1.1). */
  discountAmount: '$0.00',
  /** "Total cost" для пустого поля (1.2). */
  totalCost: '$0.00',
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noDiscount: '1.1 "Discount" рассчитывается как отсутствие скидки для нулевого числа токенов.',
    zeroTotalCost: '1.2 "Total cost" отображает $0.00.',
  },
};
