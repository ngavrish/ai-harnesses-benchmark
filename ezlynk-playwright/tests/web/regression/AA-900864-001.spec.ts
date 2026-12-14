import { SharedProfileTiersPage } from '../../../src/pages/SharedProfileTiersPage.js';
import { SHARED_PROFILE_TIERS } from '../../../src/testdata/sharedProfileTiers.js';
import { test } from '../../../src/testdata/sharedProfileTiersFixtures.js';

/**
 * AA-900864-001. Техник A в записи техника B вкладки "SHARED BY ME" нажимает "[N] profiles"
 * записи Cal ID F_SUPERDUTY_1112_67LCA и просматривает секцию "ALREADY SHARED" окна
 * "MY SHARED ECU PROFILES" (шаг 1).
 * Техник B регистрируется на адресе ящика IMAP с меткой варианта (аннотация prep-substitution).
 * Expected results (проверки в SharedProfileTiersPage): 1.1 — по отдельной проверке на профиль.
 * Preconditions и Cleanup — в фикстурах sharedProfileTiersFixtures.
 */
test(
  SHARED_PROFILE_TIERS.title,
  SHARED_PROFILE_TIERS.metadata,
  SharedProfileTiersPage.checkSharedProfileTiers,
);
