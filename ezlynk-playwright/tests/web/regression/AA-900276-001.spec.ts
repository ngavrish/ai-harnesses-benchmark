import { EcuProfileModuleBadgesPage } from '../../../src/pages/EcuProfileModuleBadgesPage.js';
import { ECU_PROFILE_MODULE_BADGES } from '../../../src/testdata/ecuProfileModuleBadges.js';
import { test } from '../../../src/testdata/ecuProfileModuleBadgesFixtures.js';

/**
 * AA-900276-001. Техник A на странице PUBLIC-папки Cal ID F_SUPERDUTY_1112_67LCA находит профили
 * "AAT-REAL ECM only", созданный из TCM-файла "AAT-REAL ECMTCM 1" профиль "AA-900276 TCM only"
 * и "AAT-REAL ECMTCM 1".
 * Expected results: 1.1 под названием только плашка "ECM"; 2.1 только плашка "TCM";
 * 3.1 плашки "ECM" и "TCM".
 */
test(
  ECU_PROFILE_MODULE_BADGES.title,
  ECU_PROFILE_MODULE_BADGES.metadata,
  EcuProfileModuleBadgesPage.checkModuleBadges,
);
