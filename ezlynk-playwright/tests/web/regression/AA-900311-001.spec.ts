import { ProfileFolderDeleteOptionPage } from '../../../src/pages/ProfileFolderDeleteOptionPage.js';
import { PROFILE_FOLDER_DELETE_OPTION } from '../../../src/testdata/profileFolderDeleteOption.js';
import { test } from '../../../src/testdata/profileFolderDeleteOptionFixtures.js';

/**
 * AA-900311-001. Техник A на странице первой папки Cal ID (F_SUPERDUTY_1112_67LCA) наводит курсор на папку
 * "AA-900311 public folder" (вкладка PUBLIC) и "AA-900311 draft folder" (вкладка DRAFT) и открывает их меню 3dot.
 * Expected results: 1.1 рядом с записью отображается кнопка с иконкой 3dot; 2.1 опция "Delete"
 * отображается для public- и draft-папок.
 */
test(
  PROFILE_FOLDER_DELETE_OPTION.title,
  PROFILE_FOLDER_DELETE_OPTION.metadata,
  ProfileFolderDeleteOptionPage.checkFolderDeleteOption,
);
