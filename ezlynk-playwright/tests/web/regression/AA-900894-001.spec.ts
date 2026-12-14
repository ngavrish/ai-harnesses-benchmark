import { AutoLynkQueueSortPage } from '../../../src/pages/AutoLynkQueueSortPage.js';
import { AUTO_LYNK_QUEUE_SORT } from '../../../src/testdata/autoLynkQueueSort.js';
import { test } from '../../../src/testdata/autoLynkQueueSortFixtures.js';

/**
 * AA-900894-001. Техник A на вкладке "QUEUE" раздела "Auto Lynk" (записи PREP-AL-1) по очереди
 * нажимает заголовки столбцов "VIN / Agent SN", "Lynk Capability", "Auto Share Profiles".
 * Expected results:
 * 1.1 Записи упорядочены по значениям столбца "VIN / Agent SN" в выбранном направлении.
 * 2.1 Записи упорядочены по значениям столбца "Lynk Capability" в выбранном направлении.
 * 3.1 Записи упорядочены по значениям столбца "Auto Share Profiles" в выбранном направлении.
 * Preconditions (фикстура): вход техником A, вкладка "QUEUE" со списком записей.
 * Cleanup (фикстура): вернуть исходную сортировку списка.
 */
test(
  AUTO_LYNK_QUEUE_SORT.title,
  AUTO_LYNK_QUEUE_SORT.metadata,
  AutoLynkQueueSortPage.checkQueueSorting,
);
