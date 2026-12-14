import { CloudPidsRestrictedSortPage } from '../../../src/pages/CloudPidsRestrictedSortPage.w4.js';
import { CLOUD_PIDS_RESTRICTED_SORT } from '../../../src/testdata/cloudPidsRestrictedSort.w4.js';
import { test } from '../../../src/testdata/cloudPidsRestrictedSortFixtures.w4.js';

/**
 * AA-901300-001. Сортировка Restricted-конфигураций по "Version", "Name" и "Modified at".
 * Expected results:
 * 1.1 После первого нажатия записи упорядочены по значению "Version" в направлении, указанном
 * индикатором сортировки столбца.
 * 1.2 После повторного нажатия направление сортировки меняется на противоположное, порядок записей
 * обратный порядку после первого нажатия.
 * 2.1 После первого нажатия записи упорядочены по значению "Name" в алфавитном порядке в
 * направлении, указанном индикатором сортировки столбца.
 * 2.2 После повторного нажатия порядок записей обратный порядку после первого нажатия.
 * 3.1 После первого нажатия записи упорядочены по дате и времени "Modified at" в направлении,
 * указанном индикатором сортировки столбца.
 * 3.2 После повторного нажатия порядок записей обратный порядку после первого нажатия.
 * Preconditions (фикстура): вход администратором, три конфигурации кейса с попарно различными
 * "Version", "Name", "Modified at" (создаются один раз и переиспользуются), вкладка "RESTRICTED".
 * Cleanup (фикстура): данные не изменяются.
 */
test(
  CLOUD_PIDS_RESTRICTED_SORT.title,
  CLOUD_PIDS_RESTRICTED_SORT.metadata,
  CloudPidsRestrictedSortPage.checkColumnSorting,
);
