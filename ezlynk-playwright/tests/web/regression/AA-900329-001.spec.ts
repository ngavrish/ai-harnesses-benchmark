import { EcuProfileTabBarPage } from '../../../src/pages/EcuProfileTabBarPage.js';
import { ECU_PROFILE_TAB_BAR } from '../../../src/testdata/ecuProfileTabBar.js';
import { test } from '../../../src/testdata/ecuProfileTabBarFixtures.js';

/**
 * AA-900329-001. Техник A на вкладке INFO собственного public-профиля "AA-900329 profile" (копия
 * "AAT-REAL ECMTCM public" в Cal ID F_SUPERDUTY_1112_67LCA, расшаренная технику B) просматривает
 * панель вкладок. Expected results: 1.1 вкладки "INFO", "BINARIES & CONFIGURATIONS",
 * "TECH-TO-TECH SHARING (1)", "CAN COMMANDS (0)" и "CUSTOMERS (0)"; 1.2 X равно числу техников,
 * которым профиль расшарен, а у полученного техником B профиля X равно 0; 1.3 Y равно числу CAN-команд профиля; 1.4 Z равно числу кастомеров,
 * на машинах которых установлен профиль.
 */
test(
  ECU_PROFILE_TAB_BAR.title,
  ECU_PROFILE_TAB_BAR.metadata,
  EcuProfileTabBarPage.checkProfileTabBar,
);
