import { SharingTabUnshareRevokePage } from '../../../src/pages/SharingTabUnshareRevokePage.js';
import { SHARING_TAB_UNSHARE_REVOKE } from '../../../src/testdata/sharingTabUnshareRevoke.js';
import { test } from '../../../src/testdata/sharingTabUnshareRevokeFixtures.js';

/**
 * AA-900887-001. Техник A на вкладке "TECH-TO-TECH SHARING" профиля "AAT-REAL ECMTCM 1" нажимает
 * "Unshare" в записи техника B и "Stop sharing" в окне "STOP SHARING ECU PROFILE", после чего у техника B
 * в корневой папке Cal ID F_SUPERDUTY_1112_67LCA нет ни профиля, ни его public- и draft-копий (шаги 1–3).
 * Expected results (каждый пункт — отдельная проверка в SharingTabUnshareRevokePage): 1.1, 2.1, 3.1.
 * Preconditions и Cleanup — в фикстурах sharingTabUnshareRevokeFixtures.
 */
test(
  SHARING_TAB_UNSHARE_REVOKE.title,
  SHARING_TAB_UNSHARE_REVOKE.metadata,
  SharingTabUnshareRevokePage.checkSharingTabUnshareRevoked,
);
