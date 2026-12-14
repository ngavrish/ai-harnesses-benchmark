import { SupportViewBalanceHistoryPage } from '../../../src/pages/SupportViewBalanceHistoryPage.js';
import { SUPPORT_VIEW_BALANCE_HISTORY } from '../../../src/testdata/supportViewBalanceHistory.js';
import { test } from '../../../src/testdata/supportViewBalanceHistoryFixtures.js';

/**
 * AA-901362-001. В разделе "Technician" результатов поиска доступна "View balance history".
 * Expected results:
 * 1.1 В разделе доступна кнопка "View balance history".
 * 1.2 Кнопки "Add tokens" в разделе нет.
 * Preconditions (фикстура): техник "Test Only Tech 1", вход сотрудника поддержки (SUPPORT_EMAIL),
 * результаты глобального поиска техника.
 * Cleanup: данные не изменяются; фикстура выходит из аккаунта и удаляет письма подтверждения.
 */
test(
  SUPPORT_VIEW_BALANCE_HISTORY.title,
  SUPPORT_VIEW_BALANCE_HISTORY.metadata,
  SupportViewBalanceHistoryPage.checkViewBalanceHistoryOnly,
);
