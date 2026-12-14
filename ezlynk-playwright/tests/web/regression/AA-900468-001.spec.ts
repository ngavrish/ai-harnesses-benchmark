import { EcuProfilePublishFoldersPage } from '../../../src/pages/EcuProfilePublishFoldersPage.js';
import { ECU_PROFILE_PUBLISH_FOLDERS } from '../../../src/testdata/ecuProfilePublishFolders.js';
import { test } from '../../../src/testdata/ecuProfilePublishFoldersFixtures.js';

/**
 * AA-900468-001. Техник A на вкладке INFO своей draft-копии Cal ID F_SUPERDUTY_1112_67LCA нажимает 3dot →
 * "Publish". Expected results: 1.1 дропдаун с "Publish"; 2.1 шаг "1. Select folder to publish"; 2.2 корень
 * Cal ID и те же подпапки, что на вкладке "PUBLIC (N)"; 2.3 корень выбран по умолчанию, рядом галочка.
 */
test(
  ECU_PROFILE_PUBLISH_FOLDERS.title,
  ECU_PROFILE_PUBLISH_FOLDERS.metadata,
  EcuProfilePublishFoldersPage.checkPublishWizardFolders,
);
