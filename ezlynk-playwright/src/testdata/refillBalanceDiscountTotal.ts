const CASE_ID = 'AA-901029-001';

/** Цена токена в долларах из данных кейса. */
const TOKEN_PRICE = 20;

/** Скидка кейса на пороге 50 токенов. */
const DISCOUNT_RATE = 0.05;

/** Количество токенов шага 2 (порог скидки). */
const THRESHOLD_TOKENS = 50;

/**
 * Форматирует сумму в долларах с точностью до двух знаков, как в окне "1. ADD TOKENS".
 * @param amount Сумма в долларах.
 * @returns Строка вида "$950.00".
 */
function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Данные кейса AA-901029-001: при пороговом количестве токенов "Discount" и "Total cost" рассчитываются
 * с точностью до двух знаков. Данные кейса (цена $20.00, 5% на 50 токенах) готовятся в общей таблице
 * "DISCOUNT SYSTEM", как в AA-901028-001: строка 50 — 25% временно меняется на 50 — 5%, строка 10 — 10%
 * удаляется; Cleanup возвращает обе — тест @serial. Учётные данные и пароль {{TEST_PASSWORD}} — только
 * из окружения.
 */
export const REFILL_BALANCE_DISCOUNT_TOTAL = {
  caseId: CASE_ID,
  title:
    'При пороговом количестве токенов "Discount" и "Total cost" рассчитываются с точностью до двух знаков @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Значения поля "Tokens to add" по шагам 1–2. */
  tokens: { step1: 49, step2: THRESHOLD_TOKENS },
  /** Подсказка шага 1 (1.1). */
  hint: 'Add 1 more token to get 5% discount',
  /** "Discount" для 50 токенов: 5% от 50 × $20.00 = $50.00 (2.1). */
  discountAmount: formatUsd(THRESHOLD_TOKENS * TOKEN_PRICE * DISCOUNT_RATE),
  /** "Total cost" для 50 токенов: 50 × $20.00 × (1 − 0.05) = $950.00 (2.2). */
  totalCost: formatUsd(THRESHOLD_TOKENS * TOKEN_PRICE * (1 - DISCOUNT_RATE)),
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    hintOneToken: '1.1 Отображается "Add 1 more token to get 5% discount".',
    discountAmount: '2.1 "Discount" отображает $50.00 — 5% от 50 × $20.00.',
    totalCost:
      '2.2 "Total cost" отображает $950.00, рассчитанное как 50 × $20.00 × (1 − 0.05) и округлённое до двух знаков.',
  },
};
