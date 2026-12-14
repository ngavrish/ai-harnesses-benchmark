import { EcuProfileDraftCopyNestedPage } from '../../../src/pages/EcuProfileDraftCopyNestedPage.js';
import { ECU_PROFILE_DRAFT_COPY_NESTED } from '../../../src/testdata/ecuProfileDraftCopyNested.js';
import { test } from '../../../src/testdata/ecuProfileDraftCopyNestedFixtures.js';

/**
 * AA-900483-001. Техник A в таблице вложенной Draft-подпапки Cal ID F_SUPERDUTY_1112_67LCA на вкладке
 * "DRAFT (M)" нажимает 3dot в строке своего draft ECU-профиля, выбирает "Copy", снимает чекбокс
 * "Open in editor", нажимает "Create" и "OK" в окне "PROFILE CREATED". Expected results:
 * 1.1 открывается дропдаун с опцией "Copy";
 * 2.1 открывается модальное окно "Create a copy";
 * 3.1 чекбокс "Open in editor" выключен;
 * 4.1 открывается модальное окно "PROFILE CREATED";
 * 5.1 модальное окно закрывается, а копия отображается в той же Draft-подпапке, что и исходный профиль.
 */
test(
  ECU_PROFILE_DRAFT_COPY_NESTED.title,
  ECU_PROFILE_DRAFT_COPY_NESTED.metadata,
  EcuProfileDraftCopyNestedPage.checkCopyInNestedSubfolder,
);
