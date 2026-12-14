import { EcuProfileMoveModalPage } from '../../../src/pages/EcuProfileMoveModalPage.w4.js';
import { ECU_PROFILE_MOVE_MODAL } from '../../../src/testdata/ecuProfileMoveModal.w4.js';
import { test } from '../../../src/testdata/ecuProfileMoveModalFixtures.w4.js';

/**
 * AA-900474-001. Техник A на вкладке INFO профиля "AAT-REAL pub 3" нажимает 3dot, выбирает "Move" и в окне
 * "MOVE 1 ITEM TO" выбирает подпапку "AAT-REAL Target folder". Expected results: 1.1 дропдаун с опцией "Move";
 * 2.1 окно "MOVE 1 ITEM TO"; 2.2 корневая папка Cal ID и подпапки PUBLIC; 2.3 галочка у текущей подпапки,
 * "Move" неактивна; 3.1 галочка переходит к новой подпапке; 3.2 "Move" активна.
 */
test(
  ECU_PROFILE_MOVE_MODAL.title,
  ECU_PROFILE_MOVE_MODAL.metadata,
  EcuProfileMoveModalPage.checkMoveModal,
);
