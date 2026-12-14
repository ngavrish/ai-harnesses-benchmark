import { EcuProfileCopiesDraftRootPage } from '../../../src/pages/EcuProfileCopiesDraftRootPage.js';
import { ECU_PROFILE_COPIES_DRAFT_ROOT } from '../../../src/testdata/ecuProfileCopiesDraftRoot.js';
import { test } from '../../../src/testdata/ecuProfileCopiesDraftRootFixtures.js';

/**
 * AA-900480-001. Техник A в Cal ID F_SUPERDUTY_1112_67LCA копирует с выключенным "Open in editor"
 * "AAT-REAL pub 5" из корня PUBLIC, "AAT-REAL pub 3" из PUBLIC-подпапки "AAT-REAL Folder with content"
 * и собственный draft-профиль из корня DRAFT; каждая копия появляется в корне DRAFT.
 * Expected results: 1.1 дропдаун с "Copy"; 2.1 окно "Create a copy" для профиля из корня;
 * 3.1 чекбокс выключен; 4.1 окно "PROFILE CREATED"; 5.1 окно закрывается;
 * 6.1 копия public-профиля из корня в корне DRAFT; 7.1 открыта Public-подпапка с исходным профилем;
 * 8.1 дропдаун с "Copy"; 9.1 окно "Create a copy" для профиля из подпапки; 10.1 чекбокс выключен;
 * 11.1 окно "PROFILE CREATED"; 12.1 окно закрывается; 13.1 копия профиля из подпапки в корне DRAFT;
 * 14.1 дропдаун с "Copy"; 15.1 окно "Create a copy" для draft-профиля; 16.1 чекбокс выключен;
 * 17.1 окно "PROFILE CREATED"; 18.1 окно закрывается, копия draft-профиля в корне DRAFT.
 */
test(
  ECU_PROFILE_COPIES_DRAFT_ROOT.title,
  ECU_PROFILE_COPIES_DRAFT_ROOT.metadata,
  EcuProfileCopiesDraftRootPage.checkCopiesLandInDraftRoot,
);
