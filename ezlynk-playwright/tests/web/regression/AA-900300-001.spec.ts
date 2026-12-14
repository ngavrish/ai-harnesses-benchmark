import { EcuProfileToDraftsOptionPage } from '../../../src/pages/EcuProfileToDraftsOptionPage.js';
import { ECU_PROFILE_TO_DRAFTS_OPTION } from '../../../src/testdata/ecuProfileToDraftsOption.js';
import { test } from '../../../src/testdata/ecuProfileToDraftsOptionFixtures.js';

/**
 * AA-900300-001. Техник A в папке Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC по очереди наводит
 * курсор на записи "AAT-REAL ECMTCM 1" (своя, расшаренная), "AAT-REAL B rated" (техника B),
 * "AA-900300 OEM" (своя, не редактируемая) и "AA-900300 editable" (своя, нерасшаренная,
 * редактируемая; создаётся подготовкой) и нажимает у каждой кнопку 3dot.
 * Expected results: 1.1 рядом с записью отображается кнопка с иконкой 3dot; 2.1 опция "To drafts"
 * отображается только для собственного нерасшаренного редактируемого public-профиля.
 */
test(
  ECU_PROFILE_TO_DRAFTS_OPTION.title,
  ECU_PROFILE_TO_DRAFTS_OPTION.metadata,
  EcuProfileToDraftsOptionPage.checkToDraftsOption,
);
