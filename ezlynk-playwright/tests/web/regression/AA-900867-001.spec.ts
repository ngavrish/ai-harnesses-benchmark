import { SharedProfileCustomTierPage } from '../../../src/pages/SharedProfileCustomTierPage.js';
import { SHARED_PROFILE_CUSTOM_TIER } from '../../../src/testdata/sharedProfileCustomTier.js';
import { test } from '../../../src/testdata/sharedProfileCustomTierFixtures.js';

/**
 * AA-900867-001. Техник A в записи техника B вкладки "SHARED BY ME" нажимает "[N] profiles"
 * записи Cal ID F_SUPERDUTY_1112_67LCA, в секции "AVAILABLE FOR SHARING" окна
 * "MY SHARED ECU PROFILES" открывает выбор тира профиля "AAT-REAL pub 5" (шаг 1) и выбирает
 * тир "AA-900867 custom" (шаг 2).
 * Техник B регистрируется на адресе ящика IMAP с меткой варианта (аннотация prep-substitution).
 * Expected results (проверки в SharedProfileCustomTierPage): 1.1 — "Basic access", "Full access"
 * и "AA-900867 custom" отдельными проверками; 2.1 — выбранный тир у профиля.
 * Preconditions (включая кастомный тир) и Cleanup ("Full access", "Done", "Delete shares") —
 * в фикстурах sharedProfileCustomTierFixtures.
 */
test(
  SHARED_PROFILE_CUSTOM_TIER.title,
  SHARED_PROFILE_CUSTOM_TIER.metadata,
  SharedProfileCustomTierPage.checkSharedProfileCustomTier,
);
