import { CalIdShareDeletePage } from '../../../src/pages/CalIdShareDeletePage.js';
import { CAL_ID_SHARE_DELETE } from '../../../src/testdata/calIdShareDelete.js';
import { test } from '../../../src/testdata/calIdShareDeleteFixtures.js';

/**
 * AA-900878-001. Техник A в списке Cal ID шар техника B нажимает "Delete shares" в записи Cal ID
 * R672350BCA и "Delete" в окне "DELETE SHARES", после чего у техника B в корневой папке R672350BCA нет
 * ни "AAT-REAL RAM 4MB", ни его public- и draft-копий (шаги 1–3).
 * Expected results (каждый пункт — отдельная проверка в CalIdShareDeletePage): 1.1, 2.1, 3.1.
 * Preconditions и Cleanup — в фикстурах calIdShareDeleteFixtures.
 */
test(
  CAL_ID_SHARE_DELETE.title,
  CAL_ID_SHARE_DELETE.metadata,
  CalIdShareDeletePage.checkCalIdSharesDeleted,
);
