import { TokenDiscountMaxPercentPage } from '../../../src/pages/TokenDiscountMaxPercentPage.js';
import { TOKEN_DISCOUNT_MAX_PERCENT } from '../../../src/testdata/tokenDiscountMaxPercent.js';
import { test } from '../../../src/testdata/tokenDiscountMaxPercentFixtures.js';

/**
 * AA-901351-001. Администратор добавляет в "DISCOUNT SYSTEM" скидки 3 — 20% и 6 — 5%,
 * техник A во второй сессии открывает "Refill balance" и вводит 9 токенов.
 * Expected results:
 * 1.1 в таблице появляется строка 3 — 20%;
 * 2.1 в таблице появляется строка 6 — 5%;
 * 5.1 "Discount" — $36.00 (20% от "Subtotal" $180.00): применяется наибольший процент.
 * Preconditions (вход администратора и техника A, нет порогов 0–9) и Cleanup (закрыть окно
 * "1. ADD TOKENS", удалить обе скидки кейса, сверить 10/50/200) — в фикстуре.
 */
test(
  TOKEN_DISCOUNT_MAX_PERCENT.title,
  TOKEN_DISCOUNT_MAX_PERCENT.metadata,
  TokenDiscountMaxPercentPage.checkMaxPercentApplied,
);
