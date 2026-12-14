import { AutoLynkFilterMismatchPage } from '../../../src/pages/AutoLynkFilterMismatchPage.js';
import { AUTO_LYNK_FILTER_MISMATCH } from '../../../src/testdata/autoLynkFilterMismatch.js';
import { test } from '../../../src/testdata/autoLynkFilterMismatchFixtures.js';

/**
 * AA-900892-001. Техник A на вкладке "QUEUE" раздела "Auto Lynk" (записи PREP-AL-1, фильтры выключены,
 * поиск пуст) включает быстрый фильтр "Agent SN" и вводит в поиск "All VINs / Agent SNs" VIN
 * 1FT7W2BT3BEA99001.
 * Expected results: 2.1 вместо таблицы плейсхолдер "No items to display" с пояснением
 * "No items found to match specified filters.", хотя автолинк VIN в "QUEUE" есть.
 * Preconditions (фикстура): вход техником A, QUEUE без фильтров и поиска.
 * Cleanup (фикстура): очистить поиск, выключить "Agent SN".
 */
test(
  AUTO_LYNK_FILTER_MISMATCH.title,
  AUTO_LYNK_FILTER_MISMATCH.metadata,
  AutoLynkFilterMismatchPage.checkFilterMismatchPlaceholder,
);
