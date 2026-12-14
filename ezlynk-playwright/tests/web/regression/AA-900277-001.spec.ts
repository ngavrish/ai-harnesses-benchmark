import { EcuProfileOemNotEditablePage } from '../../../src/pages/EcuProfileOemNotEditablePage.js';
import { ECU_PROFILE_OEM_NOT_EDITABLE } from '../../../src/testdata/ecuProfileOemNotEditable.js';
import { test } from '../../../src/testdata/ecuProfileOemNotEditableFixtures.js';

/**
 * AA-900277-001. Техник A на странице PUBLIC-папки Cal ID F_SUPERDUTY_1112_67LCA находит созданный
 * в Preconditions OEM-профиль "AA-900277 OEM" (ECM + TCM, оба файла OEM).
 * Expected results: 1.1 под названием плашка "NOT EDITABLE"; 1.2 плашек "ECM" и "TCM" нет.
 */
test(
  ECU_PROFILE_OEM_NOT_EDITABLE.title,
  ECU_PROFILE_OEM_NOT_EDITABLE.metadata,
  EcuProfileOemNotEditablePage.checkOemNotEditableBadge,
);
