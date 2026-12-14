import { ProfileFolderBreadcrumbsPage } from '../../../src/pages/ProfileFolderBreadcrumbsPage.js';
import { PROFILE_FOLDER_BREADCRUMBS } from '../../../src/testdata/profileFolderBreadcrumbs.js';
import { test } from '../../../src/testdata/profileFolderBreadcrumbsFixtures.js';

/**
 * AA-900313-001. Техник A открывает "AA-900313 public folder" в первой папке Cal ID вкладки PUBLIC и
 * "AA-900313 draft folder" в той же папке Cal ID вкладки DRAFT и возвращается по крошке Cal ID.
 * Expected results: 1.1/3.1 крошки "Public/Draft ECU Profiles" › Cal ID › папка; 2.1/4.1 открывается
 * корневая public-/draft-папка Cal ID.
 */
test(
  PROFILE_FOLDER_BREADCRUMBS.title,
  PROFILE_FOLDER_BREADCRUMBS.metadata,
  ProfileFolderBreadcrumbsPage.checkFolderBreadcrumbs,
);
