import { SwitchMixedConfigPage } from '../../../src/pages/SwitchMixedConfigPage.js';
import { SWITCH_MIXED_CONFIG } from '../../../src/testdata/switchMixedConfig.js';
import { test } from '../../../src/testdata/switchMixedConfigFixtures.js';

/**
 * AA-900505-001. Техник A на вкладке "BINARIES & CONFIGURATIONS" своего ECU-профиля через 3dot →
 * "Switch configuration" выбирает Custom-конфигурацию для ECM и Extended-конфигурацию для TCM и
 * подтверждает; блок "PROFILE CONFIGURATION" показывает выбранные конфигурации, ECU Editor —
 * "CUSTOM ECM MAPS", "CUSTOM TCM MAPS" и "TCM MAPS" без "ECM MAPS" (шаги 1–6).
 * Expected results (каждый пункт — отдельная проверка в SwitchMixedConfigPage):
 * 1.1, 2.1, 3.1, 4.1, 5.1, 6.1.
 * Preconditions и Cleanup — в фикстурах switchMixedConfigFixtures.
 */
test(
  SWITCH_MIXED_CONFIG.title,
  SWITCH_MIXED_CONFIG.metadata,
  SwitchMixedConfigPage.checkMixedConfigShown,
);
