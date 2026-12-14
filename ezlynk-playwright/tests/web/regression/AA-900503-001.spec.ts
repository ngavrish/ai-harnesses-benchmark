import { SwitchNoConfigPage } from '../../../src/pages/SwitchNoConfigPage.js';
import { SWITCH_NO_CONFIG } from '../../../src/testdata/switchNoConfig.js';
import { test } from '../../../src/testdata/switchNoConfigFixtures.js';

/**
 * AA-900503-001. Техник A на вкладке "BINARIES & CONFIGURATIONS" своего ECU-профиля через 3dot →
 * "Switch configuration" выбирает "No configuration" для ECM и TCM и подтверждает; поля
 * "ECM configuration" и "TCM configuration" показывают "No configuration", ECU Editor вместо списка мап —
 * плейсхолдер (шаги 1–6).
 * Expected results (каждый пункт — отдельная проверка в SwitchNoConfigPage):
 * 1.1, 2.1, 3.1, 4.1, 5.1, 6.1.
 * Preconditions и Cleanup — в фикстурах switchNoConfigFixtures.
 */
test(SWITCH_NO_CONFIG.title, SWITCH_NO_CONFIG.metadata, SwitchNoConfigPage.checkNoConfigShown);
