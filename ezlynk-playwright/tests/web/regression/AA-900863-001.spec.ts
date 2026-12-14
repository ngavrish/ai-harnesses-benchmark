import { NewShareProfilesAddPage } from '../../../src/pages/NewShareProfilesAddPage.w4.js';
import { NEW_SHARE_PROFILES_ADD } from '../../../src/testdata/newShareProfilesAdd.js';
import { test } from '../../../src/testdata/newShareProfilesAddFixtures.w4.js';

/**
 * AA-900863-001. Техник A на вкладке "SHARED BY ME" нажимает "New share" (шаг 1), вводит Email
 * техника B (шаг 2), нажимает "Next", выбирает Cal ID F_SUPERDUTY_1112_67LCA и профили
 * "AAT-REAL pub 3" и "AAT-REAL pub 4" (папка "AAT-REAL Target folder"), вводит uses 5 и нажимает
 * "Share" на шаге "4. ADD USES" (шаг 3).
 * Техник B регистрируется на адресе ящика IMAP с меткой варианта (аннотация prep-substitution).
 * Expected results (проверки в NewShareProfilesAddPage): 1.1, 3.1.
 * Preconditions и Cleanup — в фикстурах newShareProfilesAddFixtures.
 */
test(
  NEW_SHARE_PROFILES_ADD.title,
  NEW_SHARE_PROFILES_ADD.metadata,
  NewShareProfilesAddPage.checkNewShareProfilesAdd,
);
