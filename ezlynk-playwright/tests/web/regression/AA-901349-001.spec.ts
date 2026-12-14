import { TokenDiscountEditPage } from '../../../src/pages/TokenDiscountEditPage.js';
import { TOKEN_DISCOUNT_EDIT } from '../../../src/testdata/tokenDiscountEdit.js';
import { test } from '../../../src/testdata/tokenDiscountEditFixtures.js';

/**
 * AA-901349-001. Администратор меняет в "DISCOUNT SYSTEM" скидку 7 токенов — 12% на 4 — 18%,
 * техник A во второй сессии открывает "Refill balance" и вводит 9 токенов.
 * Expected results:
 * 3.1 та же скидка показывает 4 — 18%, строки 7 — 12% нет, новых строк нет;
 * 6.1 "Discount" — $32.40 (18% от "Subtotal" $180.00) для 9 токенов.
 * Preconditions (вход администратора и техника A, нет строк 0–9, скидка 7 — 12%) и Cleanup
 * (закрыть окно "1. ADD TOKENS", удалить скидку кейса) — в фикстуре.
 */
test(
  TOKEN_DISCOUNT_EDIT.title,
  TOKEN_DISCOUNT_EDIT.metadata,
  TokenDiscountEditPage.checkDiscountEdited,
);
