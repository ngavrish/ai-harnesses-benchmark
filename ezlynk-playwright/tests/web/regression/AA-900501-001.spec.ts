import { SwitchDefaultConfigPage } from '../../../src/pages/SwitchDefaultConfigPage.js';
import { SWITCH_DEFAULT_CONFIG } from '../../../src/testdata/switchDefaultConfig.js';
import { test } from '../../../src/testdata/switchDefaultConfigFixtures.js';

/**
 * AA-900501-001. Техник A на вкладке "BINARIES & CONFIGURATIONS" своего ECU-профиля через 3dot →
 * "Switch configuration" выбирает Default-конфигурации ECM и TCM и подтверждает; блок
 * "PROFILE CONFIGURATION" показывает выбранные Default-конфигурации, ECU Editor — "ECM MAPS" и
 * "TCM MAPS" без блоков CUSTOM (шаги 1–6).
 * Expected results (каждый пункт — отдельная проверка в SwitchDefaultConfigPage):
 * 1.1, 2.1, 3.1, 4.1, 5.1, 6.1.
 * Preconditions и Cleanup — в фикстурах switchDefaultConfigFixtures.
 */
test(
  SWITCH_DEFAULT_CONFIG.title,
  SWITCH_DEFAULT_CONFIG.metadata,
  SwitchDefaultConfigPage.checkDefaultConfigShown,
);
