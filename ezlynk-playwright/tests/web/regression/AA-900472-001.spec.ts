import { EcuProfileToDraftsRootPage } from '../../../src/pages/EcuProfileToDraftsRootPage.js';
import { ECU_PROFILE_TO_DRAFTS_ROOT } from '../../../src/testdata/ecuProfileToDraftsRoot.js';
import { test } from '../../../src/testdata/ecuProfileToDraftsRootFixtures.js';

/**
 * AA-900472-001. Техник A в таблице исходной Public-папки своего нерасшаренного редактируемого не-OEM public
 * ECU-профиля Cal ID F_SUPERDUTY_1112_67LCA нажимает 3dot в строке профиля, выбирает "To drafts" и нажимает
 * "Confirm" при выбранной корневой папке Cal ID. Expected results: 1.1 дропдаун с опцией "To drafts";
 * 2.1 модальное окно "SELECT A DRAFT FOLDER" с выбранной корневой папкой Cal ID; 3.1 модальное окно
 * закрывается; 3.2 профиль отсутствует в исходной Public-папке и отображается в корневой папке того же
 * Cal ID на вкладке "DRAFT (M)".
 */
test(
  ECU_PROFILE_TO_DRAFTS_ROOT.title,
  ECU_PROFILE_TO_DRAFTS_ROOT.metadata,
  EcuProfileToDraftsRootPage.checkMoveToDraftRoot,
);
