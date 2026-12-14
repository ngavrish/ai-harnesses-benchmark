import { EcuProfileSwitchConfigOptionPage } from '../../../src/pages/EcuProfileSwitchConfigOptionPage.w3.js';
import { ECU_PROFILE_SWITCH_CONFIG_OPTION } from '../../../src/testdata/ecuProfileSwitchConfigOption.w3.js';
import { test } from '../../../src/testdata/ecuProfileSwitchConfigOptionFixtures.w3.js';

/**
 * AA-900308-001. Техник A наводит курсор на профили "AAT-REAL ECMTCM 1", "AA-900308 OEM" и
 * "AAT-REAL B rated" в папке Cal ID F_SUPERDUTY_1112_67LCA вкладки "PUBLIC (N)" и на профиль
 * "AAT-REAL AA-900675 copy" той же папки вкладки "DRAFT (M)" и нажимает у каждого кнопку 3dot.
 * Expected results: 1.1 рядом с записью отображается кнопка с иконкой 3dot; 2.1 опция
 * "Switch configuration" отображается только для собственных редактируемых public- и draft-профилей.
 */
test(
  ECU_PROFILE_SWITCH_CONFIG_OPTION.title,
  ECU_PROFILE_SWITCH_CONFIG_OPTION.metadata,
  EcuProfileSwitchConfigOptionPage.checkSwitchConfigOption,
);
