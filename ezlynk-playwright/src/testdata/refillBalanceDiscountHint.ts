const CASE_ID = 'AA-901028-001';

/**
 * Данные кейса AA-901028-001: подсказка о скидке на границе 90% порога и единственное число "token".
 * Данные кейса (порог 5% на 50 токенах) готовятся в общей таблице "DISCOUNT SYSTEM": строка 50 — 25%
 * временно меняется на 50 — 5%, строка 10 — 10% удаляется; Cleanup возвращает обе — тест @serial.
 * Учётные данные администратора, адрес стенда и пароль {{TEST_PASSWORD}} берутся из
 * TOKEN_DISCOUNT_PURCHASE (только из окружения).
 */
export const REFILL_BALANCE_DISCOUNT_HINT = {
  caseId: CASE_ID,
  title:
    'Подсказка о скидке появляется на границе 90% порога и учитывает единственное число токена @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Строка порога кейса: до подготовки 50 — 25%, на время кейса 50 — 5%. */
  threshold: { tokenAmount: 50, originalPercent: 25, casePercent: 5 },
  /** Строка нижнего порога, которая на время кейса удаляется (иначе при 50 токенах действует 10%). */
  lowerDiscount: { tokenAmount: 10, percentOff: 10 },
  /** Цена токена в долларах: "Subtotal" = количество × цена. */
  tokenPrice: 20,
  /** Значения поля "Tokens to add" по шагам 1–4. */
  tokens: { step1: 45, step2: 44, step3: 49, step4: 50 },
  /** Подсказки о скидке шагов 1 и 3. */
  hints: {
    step1: 'Add 5 more tokens to get 5% discount',
    step3: 'Add 1 more token to get 5% discount',
  },
  /** Сумма "Discount" для 50 токенов: 5% от $1,000.00. */
  discountAmount: '$50.00',
  editDiscountItem: 'Edit discount',
  editDiscountTitle: 'Edit discount',
  saveButton: 'Save',
  addButton: 'Add',
  /** Сколько ждать, пока параллельный прогон этого кейса вернёт строки 10 — 10% и 50 — 25%. */
  baselineWaitMs: 180000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    hintFiveTokens: '1.1 Отображается "Add 5 more tokens to get 5% discount".',
    hintHiddenBelow: '2.1 Подсказка о скидке скрыта.',
    hintOneToken: '3.1 Отображается "Add 1 more token to get 5% discount".',
    discountAmount:
      '4.1 "Discount" отображает сумму скидки в долларах — 5% от стоимости 50 токенов.',
    hintHiddenAtThreshold: '4.2 Подсказка о скидке скрыта.',
  },
};
