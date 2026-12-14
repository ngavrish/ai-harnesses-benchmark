import { SupportBalanceHistoryPage } from '../../../src/pages/SupportBalanceHistoryPage.js';
import { SUPPORT_BALANCE_HISTORY } from '../../../src/testdata/supportBalanceHistory.js';
import { test } from '../../../src/testdata/supportBalanceHistoryFixtures.js';

/**
 * AA-901363-001. Сотрудник поддержки в разделе "Technician" результатов поиска техника
 * "Test Only Tech 1" нажимает "View balance history".
 * Expected results: 1.1 — страница "<имя> balance history" с крошками
 * "Search results › <имя> balance history" и историей транзакций выбранного пользователя.
 * Preconditions — в фикстуре supportBalanceHistoryFixtures; Cleanup не требуется.
 */
test(
  SUPPORT_BALANCE_HISTORY.title,
  SUPPORT_BALANCE_HISTORY.metadata,
  SupportBalanceHistoryPage.checkBalanceHistoryOpened,
);
