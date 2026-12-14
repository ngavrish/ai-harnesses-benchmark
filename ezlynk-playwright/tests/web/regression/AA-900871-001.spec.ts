import { SharedShareAllPage } from '../../../src/pages/SharedShareAllPage.js';
import { SHARED_SHARE_ALL } from '../../../src/testdata/sharedShareAll.js';
import { test } from '../../../src/testdata/sharedShareAllFixtures.js';

/**
 * AA-900871-001. Техник A в окне "MY SHARED ECU PROFILES" записи Cal ID F_SUPERDUTY_1112_67LCA
 * техника B нажимает "Share all" и "Done" (шаги 1–2), снова открывает окно (шаг 3), нажимает
 * "Unshare all" и "Done" (шаги 4–5); профили лежат в нескольких подпапках списка.
 * Техник B регистрируется на адресе ящика IMAP с меткой варианта (аннотация prep-substitution).
 * Expected results (проверки в SharedShareAllPage): 2.1, 5.1.
 * Preconditions и Cleanup — в фикстурах sharedShareAllFixtures.
 */
test(SHARED_SHARE_ALL.title, SHARED_SHARE_ALL.metadata, SharedShareAllPage.checkShareAllUnshareAll);
