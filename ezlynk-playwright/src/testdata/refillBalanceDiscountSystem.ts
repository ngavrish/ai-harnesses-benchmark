const CASE_ID = 'AA-901026-001';

/**
 * Данные кейса AA-901026-001: "Learn more" рядом с "Discount" в окне "1. ADD TOKENS" открывает
 * "OUR DISCOUNT SYSTEM". Тест ничего не создаёт и общие данные стенда не меняет.
 * Пароль окна "CONFIRMATION" ({{TEST_PASSWORD}}) берётся из REFILL_BALANCE_ADD_TOKENS.
 */
export const REFILL_BALANCE_DISCOUNT_SYSTEM = {
  caseId: CASE_ID,
  title: '"Learn more" рядом с "Discount" открывает "OUR DISCOUNT SYSTEM"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  learnMoreText: 'Learn more',
  discountSystemTitle: 'OUR DISCOUNT SYSTEM',
  gotItButton: 'Got it!',
  /** Плитка скидки: "for purchasing", порог "N+", процент "-X%". */
  discountTierPattern: /^\s*for purchasing\s+\d+\+\s+-\d+(?:\.\d+)?%\s*$/,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    discountSystemWindow: '1.1 Открывается окно "OUR DISCOUNT SYSTEM" со скидками.',
  },
};

const RETURN_CASE_ID = 'AA-901027-001';

/**
 * Данные кейса AA-901027-001: крестик или "Got it!" в окне "OUR DISCOUNT SYSTEM" возвращают
 * в окно "1. ADD TOKENS". Тест ничего не создаёт и общие данные стенда не меняет.
 */
export const RETURN_FROM_DISCOUNT_SYSTEM = {
  caseId: RETURN_CASE_ID,
  title: 'Крестик или "Got it!" возвращают из "OUR DISCOUNT SYSTEM" в "1. ADD TOKENS"',
  metadata: {
    tag: [`@${RETURN_CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: RETURN_CASE_ID },
      { type: 'tms', description: RETURN_CASE_ID },
    ],
  },
  addTokensTitle: '1. ADD TOKENS',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    returnByCross: '1.1 Открывается окно "1. ADD TOKENS".',
    returnByGotIt: '3.1 Открывается окно "1. ADD TOKENS".',
  },
};
