import { SharedFolderLevelsPage } from '../../../src/pages/SharedFolderLevelsPage.js';
import { SHARED_FOLDER_LEVELS } from '../../../src/testdata/sharedFolderLevels.js';
import { test } from '../../../src/testdata/sharedFolderLevelsFixtures.js';

/**
 * AA-900870-001. Техник A в записи техника B на вкладке "SHARED BY ME" нажимает "[N] profiles"
 * записи Cal ID F_SUPERDUTY_1112_67LCA, где расшаренный профиль "AAT-REAL pub 3" лежит во вложенных
 * подпапках, и раскрывает цепочки папок обеих секций окна "MY SHARED ECU PROFILES" (шаг 1).
 * Техник B регистрируется на адресе ящика IMAP с меткой варианта (аннотация prep-substitution).
 * Expected results (проверки в SharedFolderLevelsPage): 1.1, 1.2.
 * Preconditions и Cleanup — в фикстурах sharedFolderLevelsFixtures.
 */
test(
  SHARED_FOLDER_LEVELS.title,
  SHARED_FOLDER_LEVELS.metadata,
  SharedFolderLevelsPage.checkSharedFolderLevels,
);
