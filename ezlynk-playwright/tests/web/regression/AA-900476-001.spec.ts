import { EcuProfileDraftMoveNestedPage } from '../../../src/pages/EcuProfileDraftMoveNestedPage.js';
import { ECU_PROFILE_DRAFT_MOVE_NESTED } from '../../../src/testdata/ecuProfileDraftMoveNested.js';
import { test } from '../../../src/testdata/ecuProfileDraftMoveNestedFixtures.js';

/**
 * AA-900476-001. Техник A в Cal ID F_SUPERDUTY_1112_67LCA на вкладке DRAFT перемещает свой draft-профиль
 * из корня во вложенную подпапку через 3dot → "Move" → окно "MOVE 1 ITEM TO".
 * Expected results: 1.1 дропдаун с "Move"; 2.1 окно "MOVE 1 ITEM TO", корень выбран, "Move" неактивна;
 * 3.1 подпапка отмечена галочкой, "Move" активна; 4.1 окно закрывается;
 * 4.2 профиля нет в корне DRAFT, он во вложенной подпапке.
 */
test(
  ECU_PROFILE_DRAFT_MOVE_NESTED.title,
  ECU_PROFILE_DRAFT_MOVE_NESTED.metadata,
  EcuProfileDraftMoveNestedPage.checkDraftMoveToNested,
);
