import { BalanceHistoryCsvPage } from '../../../src/pages/BalanceHistoryCsvPage.js';
import { BALANCE_HISTORY_CSV } from '../../../src/testdata/balanceHistoryCsv.js';
import { test } from '../../../src/testdata/balanceHistoryCsvFixtures.js';

/**
 * AA-901049-001. "Download CSV" на экране "Balance History" скачивает CSV-отчёт истории баланса.
 * Expected results:
 * 1.1 В папке загрузок появляется CSV-отчёт истории баланса.
 * Preconditions (фикстура): вход техником A, экран "Balance History" (баланс в верхнем меню → "Balance history").
 * Cleanup (фикстура): удалить скачанный в этом кейсе файл.
 */
test(
  BALANCE_HISTORY_CSV.title,
  BALANCE_HISTORY_CSV.metadata,
  BalanceHistoryCsvPage.checkBalanceHistoryCsvDownload,
);
