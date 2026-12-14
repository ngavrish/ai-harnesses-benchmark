import { EcuProfileFolderShareOptionPage } from '../../../src/pages/EcuProfileFolderShareOptionPage.js';
import { ECU_PROFILE_FOLDER_SHARE_OPTION } from '../../../src/testdata/ecuProfileFolderShareOption.js';
import { test } from '../../../src/testdata/ecuProfileFolderShareOptionFixtures.js';

/**
 * AA-900312-001. Техник A в корне Cal ID F_SUPERDUTY_1112_67LCA создаёт папку "AA-900312 public folder" на
 * вкладке PUBLIC и "AA-900312 draft folder" на вкладке DRAFT, наводит курсор на каждую и открывает меню 3dot.
 * Expected results: 1.1 рядом с записью отображается кнопка 3dot; 2.1 опция "Share with technician"
 * отображается для public-папки и отсутствует для draft-папки.
 */
test(
  ECU_PROFILE_FOLDER_SHARE_OPTION.title,
  ECU_PROFILE_FOLDER_SHARE_OPTION.metadata,
  EcuProfileFolderShareOptionPage.checkFolderShareOption,
);
