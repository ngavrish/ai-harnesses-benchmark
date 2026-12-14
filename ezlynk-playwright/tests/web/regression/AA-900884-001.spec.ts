import { ProfileUnshareRevokePage } from '../../../src/pages/ProfileUnshareRevokePage.w4.js';
import { PROFILE_UNSHARE_REVOKE } from '../../../src/testdata/profileUnshareRevoke.w4.js';
import { test } from '../../../src/testdata/profileUnshareRevokeFixtures.w4.js';

/**
 * AA-900884-001. Техник A в окне "MY SHARED ECU PROFILES" нажимает "Unshare" у профиля
 * "AAT-REAL ECMTCM 1" секции "ALREADY SHARED" и "Done", после чего у техника B в корневой папке
 * Cal ID F_SUPERDUTY_1112_67LCA нет ни профиля, ни его public- и draft-копий (шаги 1–3).
 * Expected results (каждый пункт — отдельная проверка в ProfileUnshareRevokePage): 2.1, 3.1.
 * Preconditions и Cleanup — в фикстурах profileUnshareRevokeFixtures.
 */
test(
  PROFILE_UNSHARE_REVOKE.title,
  PROFILE_UNSHARE_REVOKE.metadata,
  ProfileUnshareRevokePage.checkProfileUnshareRevoked,
);
