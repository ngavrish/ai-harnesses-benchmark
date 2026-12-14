import { EcuProfileMoveToRootPage } from '../../../src/pages/EcuProfileMoveToRootPage.js';
import { ECU_PROFILE_MOVE_TO_ROOT } from '../../../src/testdata/ecuProfileMoveToRoot.js';
import { test } from '../../../src/testdata/ecuProfileMoveToRootFixtures.js';

/**
 * AA-900475-001. Техник A перемещает public-профиль "AAT-REAL pub 3" из подпапки
 * "AAT-REAL Folder with content" в корень Cal ID F_SUPERDUTY_1112_67LCA через 3dot → "Move".
 * Expected results: 1.1 дропдаун с "Move"; 2.1 окно "MOVE 1 ITEM TO", подпапка выбрана, "Move" неактивна;
 * 3.1 корень отмечен галочкой, "Move" активна; 4.1 окно закрывается;
 * 4.2 профиля нет в подпапке, он в корне Cal ID на PUBLIC.
 */
test(
  ECU_PROFILE_MOVE_TO_ROOT.title,
  ECU_PROFILE_MOVE_TO_ROOT.metadata,
  EcuProfileMoveToRootPage.checkMoveToCalIdRoot,
);
