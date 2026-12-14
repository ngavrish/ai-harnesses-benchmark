import { EcuProfileToDraftsSubfolderPage } from '../../../src/pages/EcuProfileToDraftsSubfolderPage.js';
import { ECU_PROFILE_TO_DRAFTS_SUBFOLDER } from '../../../src/testdata/ecuProfileToDraftsSubfolder.js';
import { test } from '../../../src/testdata/ecuProfileToDraftsSubfolderFixtures.js';

/**
 * AA-900473-001. Техник A в таблице исходной Public-папки своего нерасшаренного редактируемого не-OEM public
 * ECU-профиля Cal ID F_SUPERDUTY_1112_67LCA нажимает 3dot в строке профиля, выбирает "To drafts", выбирает
 * вложенную подпапку в окне "SELECT A DRAFT FOLDER" и нажимает "Confirm". Expected results: 1.1 дропдаун
 * с опцией "To drafts"; 2.1 модальное окно "SELECT A DRAFT FOLDER" с выбранной корневой папкой Cal ID;
 * 3.1 рядом с выбранной подпапкой появляется иконка галочки, а рядом с корневой папкой она исчезает;
 * 4.1 модальное окно закрывается; 4.2 профиль отсутствует в исходной Public-папке и отображается
 * в выбранной подпапке на вкладке "DRAFT (M)". Внутри папки Cal ID вкладок нет: вкладку DRAFT подтверждают
 * адрес подпапки и крошки "Draft ECU Profiles" › Cal ID › подпапка.
 */
test(
  ECU_PROFILE_TO_DRAFTS_SUBFOLDER.title,
  ECU_PROFILE_TO_DRAFTS_SUBFOLDER.metadata,
  EcuProfileToDraftsSubfolderPage.checkMoveToDraftSubfolder,
);
