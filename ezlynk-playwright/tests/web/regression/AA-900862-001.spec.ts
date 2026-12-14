import { SharedProfilesAddPage } from '../../../src/pages/SharedProfilesAddPage.w4.js';
import { SHARED_PROFILES_ADD } from '../../../src/testdata/sharedProfilesAdd.js';
import { test } from '../../../src/testdata/sharedProfilesAddFixtures.w4.js';

/**
 * AA-900862-001. Техник A на вкладке "SHARED BY ME" открывает запись техника B (шаг 1), нажимает
 * "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA (шаг 2), в секции "AVAILABLE FOR SHARING"
 * нажимает "Share" у "AAT-REAL ECM only" и "AAT-REAL pub 5" (шаг 3) и "Done" (шаг 4).
 * Техник B регистрируется на адресе ящика IMAP с меткой варианта (аннотация prep-substitution).
 * Expected results (проверки в SharedProfilesAddPage): 2.1, 4.1.
 * Preconditions и Cleanup — в фикстурах sharedProfilesAddFixtures.
 */
test(
  SHARED_PROFILES_ADD.title,
  SHARED_PROFILES_ADD.metadata,
  SharedProfilesAddPage.checkSharedProfilesAdd,
);
