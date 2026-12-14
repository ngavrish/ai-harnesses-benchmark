const CASE_ID = 'AA-901028-002';

/**
 * Данные кейса AA-901028-002: при двух подходящих подсказках показывается подсказка наибольшей скидки.
 * Данные кейса (5% на 50 и 10% на 52 токенах) готовятся в общей таблице "DISCOUNT SYSTEM": строка
 * 50 — 25% временно меняется на 50 — 5%, строка 10 — 10% удаляется, добавляется 52 — 10%; Cleanup
 * возвращает таблицу — тест @serial. Учётные данные и пароль {{TEST_PASSWORD}} — только из окружения.
 */
export const REFILL_BALANCE_HIGHEST_DISCOUNT_HINT = {
  caseId: CASE_ID,
  title: 'Подсказка о скидке показывается для наибольшего применимого процента @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Строка второй скидки кейса: 10% при 52 токенах, на время кейса добавляется. */
  higherDiscount: { tokenAmount: 52, percentOff: 10 },
  /** Значение поля "Tokens to add" шага 1. */
  tokens: 47,
  /** Подсказка о скидке 10%, ожидаемая в 1.1. */
  hint: 'Add 5 more tokens to get 10% discount',
  /** Любая подсказка о скидке 5% (1.2): "… to get 5% discount". */
  competingHint: /(?:^|\s)5%\s+discount/,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    onlyHigherHint: '1.1 Отображается только "Add 5 more tokens to get 10% discount".',
    noCompetingHint: '1.2 Конкурирующая подсказка о скидке 5% не отображается.',
  },
};
