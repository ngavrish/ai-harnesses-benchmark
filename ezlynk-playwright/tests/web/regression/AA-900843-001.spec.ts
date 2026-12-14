import { SharedByMeSortPage } from '../../../src/pages/SharedByMeSortPage.js';
import { SHARED_BY_ME_SORT } from '../../../src/testdata/sharedByMeSort.js';
import { test } from '../../../src/testdata/sharedByMeSortFixtures.js';

/**
 * AA-900843-001. Техник A на экране списка шар техника B по очереди нажимает заголовки столбцов.
 * Expected results:
 * 1.1 Записи упорядочены по "Cal ID" в выбранном направлении.
 * 2.1 Записи упорядочены по "Shared Profiles" в выбранном направлении.
 * Preconditions (фикстура): вход техником A, "Sharing To Techs" → запись техника B; в списке шар
 * Cal ID из Test Data с различными счётчиками профилей; перед шагом 1 список приводится к сортировке
 * Cal ID desc, чтобы каждый клик менял порядок строк.
 * Cleanup (фикстура): вернуть исходную сортировку списка.
 */
test(SHARED_BY_ME_SORT.title, SHARED_BY_ME_SORT.metadata, SharedByMeSortPage.checkSharesSorting);
