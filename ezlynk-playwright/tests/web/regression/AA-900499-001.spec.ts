import { SwitchExtendedConfigPage } from '../../../src/pages/SwitchExtendedConfigPage.js';
import { SWITCH_EXTENDED_CONFIG } from '../../../src/testdata/switchExtendedConfig.js';
import { test } from '../../../src/testdata/switchExtendedConfigFixtures.js';

/**
 * AA-900499-001. Техник A на вкладке "BINARIES & CONFIGURATIONS" своего ECU-профиля через 3dot →
 * "Switch configuration" выбирает Extended ECM и TCM и подтверждает; блок "PROFILE CONFIGURATION"
 * показывает выбранные Extended-конфигурации, ECU Editor — "CUSTOM ECM MAPS", "ECM MAPS",
 * "CUSTOM TCM MAPS" и "TCM MAPS" (шаги 1–6).
 * Expected results (каждый пункт — отдельная проверка в SwitchExtendedConfigPage):
 * 1.1, 2.1, 3.1, 4.1, 5.1, 6.1.
 * Preconditions и Cleanup — в фикстурах switchExtendedConfigFixtures.
 */
test(
  SWITCH_EXTENDED_CONFIG.title,
  SWITCH_EXTENDED_CONFIG.metadata,
  SwitchExtendedConfigPage.checkExtendedConfigShown,
);
