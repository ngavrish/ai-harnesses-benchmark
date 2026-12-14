import { EcuProfileInfoMenuPage } from '../../../src/pages/EcuProfileInfoMenuPage.js';
import { ECU_PROFILE_INFO_MENU } from '../../../src/testdata/ecuProfileInfoMenu.js';
import { test } from '../../../src/testdata/ecuProfileInfoMenuFixtures.js';

/**
 * AA-900332-001. Техник A записывает наборы опций меню 3dot профилей "AAT-REAL ECMTCM 1",
 * "AAT-REAL B rated" (вкладка "PUBLIC (N)") и "AAT-REAL AA-900675 copy" (вкладка "DRAFT (M)") в
 * таблице папки Cal ID F_SUPERDUTY_1112_67LCA, затем нажимает кнопку 3dot на вкладке "INFO" каждого.
 * Expected results: 1.1 открывается дропдаун с тем же набором доступных опций, что у этого профиля в
 * таблице папки Cal ID; 2.1 для каждого варианта соблюдаются ограничения "Open in Editor", "Publish",
 * "To drafts", "Share with technician", "Replace profile", "Switch configuration", "Move", "Copy",
 * "Rename" и "Delete".
 */
test(
  ECU_PROFILE_INFO_MENU.title,
  ECU_PROFILE_INFO_MENU.metadata,
  EcuProfileInfoMenuPage.checkInfoMenu,
);
