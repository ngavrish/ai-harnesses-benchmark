import { EcuProfileTabCountersPage } from '../../../src/pages/EcuProfileTabCountersPage.js';
import { ECU_PROFILE_TAB_COUNTERS } from '../../../src/testdata/ecuProfileTabCounters.js';
import { test } from '../../../src/testdata/ecuProfileTabCountersFixtures.js';

/**
 * AA-900254-001. Техник A открывает раздел "ECU Profiles", затем вкладки "DRAFT (M)" и снова
 * "PUBLIC (N)"; до шага 1 записаны значения столбца "ECU Profiles" всех папок Cal ID обеих вкладок.
 * Expected results: 1.1 открывается вкладка "PUBLIC (N)"; 1.2 N равно записанной сумме public
 * ECU-профилей; 1.3 таблица содержит все поддерживаемые Cal ID папками и столбцы "Cal ID",
 * "Applicable Vehicles", "ECU Profiles"; 2.1 открывается "DRAFT (M)", M равно записанной сумме
 * draft ECU-профилей; 2.2 таблица со столбцами "Cal ID", "Applicable Vehicles", "ECU Profiles";
 * 3.1 снова открывается "PUBLIC (N)" с исходным N.
 */
test(
  ECU_PROFILE_TAB_COUNTERS.title,
  ECU_PROFILE_TAB_COUNTERS.metadata,
  EcuProfileTabCountersPage.checkTabCounters,
);
