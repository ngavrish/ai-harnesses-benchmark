import { EcuProfileDraftSubfolderPage } from '../../../src/pages/EcuProfileDraftSubfolderPage.js';
import { ECU_PROFILE_DRAFT_SUBFOLDER } from '../../../src/testdata/ecuProfileDraftSubfolder.js';
import { test } from '../../../src/testdata/ecuProfileDraftSubfolderFixtures.js';

/**
 * AA-900439-001. Техник A в подпапке корневой папки F_SUPERDUTY_1112_67LCA на вкладке DRAFT
 * нажимает "+ New" → "Create ECU Profile" и создаёт draft-профиль "AA-900439 profile" со
 * скачанным ECM-файлом F1112C67E.bin, OEM = No, "No configuration", без "Open in Editor".
 * Expected results: 2.1 шаг "1. Review applicable vehicles" с нередактируемыми Make, Year,
 * Model, Engine, Transmission, Cal ID; 2.2 значения равны значениям корневой папки Cal ID;
 * 3.1 открывается шаг "2. Enter ecu profile name"; 15.1 в текущей вкладке открыта INFO
 * созданного профиля; 15.2 профиль в исходной подпапке Cal ID на вкладке DRAFT.
 */
test(
  ECU_PROFILE_DRAFT_SUBFOLDER.title,
  ECU_PROFILE_DRAFT_SUBFOLDER.metadata,
  EcuProfileDraftSubfolderPage.checkDraftProfileInSubfolder,
);
