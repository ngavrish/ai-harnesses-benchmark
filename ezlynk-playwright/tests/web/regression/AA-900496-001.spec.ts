import { SwitchCustomConfigPage } from '../../../src/pages/SwitchCustomConfigPage.js';
import { SWITCH_CUSTOM_CONFIG } from '../../../src/testdata/switchCustomConfig.js';
import { test } from '../../../src/testdata/switchCustomConfigFixtures.js';

/**
 * AA-900496-001. Техник A на вкладке "BINARIES & CONFIGURATIONS" исходного профиля через 3dot →
 * "Switch configuration" выбирает Custom ECM и TCM и подтверждает; ECU Editor показывает только
 * "CUSTOM ECM MAPS" и "CUSTOM TCM MAPS"; копия и шара профиля сохраняют свои конфигурации (шаги 1–8).
 * Expected results (каждый пункт — отдельная проверка в SwitchCustomConfigPage):
 * 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, 7.1, 8.1.
 * Preconditions и Cleanup — в фикстурах switchCustomConfigFixtures.
 */
test(
  SWITCH_CUSTOM_CONFIG.title,
  SWITCH_CUSTOM_CONFIG.metadata,
  SwitchCustomConfigPage.checkCustomConfigSaved,
);
