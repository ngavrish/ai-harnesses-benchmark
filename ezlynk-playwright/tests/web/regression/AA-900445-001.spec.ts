import { EcuProfileMixedOemPage } from '../../../src/pages/EcuProfileMixedOemPage.js';
import { ECU_PROFILE_MIXED_OEM } from '../../../src/testdata/ecuProfileMixedOem.js';
import { test } from '../../../src/testdata/ecuProfileMixedOemFixtures.js';

/**
 * AA-900445-001. Техник A на шаге "3. Upload binary files" визарда создания ECU-профиля для Cal ID
 * F_SUPERDUTY_1112_67LCA с загруженными F1112C67E.bin и F1112C67T.bin выбирает "No" для ECM и "Yes"
 * для TCM, Custom-конфигурацию ECM, выключает "Open in Editor", создаёт профиль "AA-900445 profile"
 * и открывает меню 3dot вкладки INFO.
 * Expected results: 3.1 на шаге "4. Select configuration" есть "ECM CONFIGURATION" и нет
 * "TCM CONFIGURATION"; 8.1 в "Profile type" две строки: "Proprietary" с плашкой "ECM" и
 * "Proprietary / OEM" с плашкой "TCM"; 8.2 "ECM configuration type" — "Custom", поля
 * "TCM configuration type" нет; 9.1 в дропдауне есть "Open in Editor".
 */
test(
  ECU_PROFILE_MIXED_OEM.title,
  ECU_PROFILE_MIXED_OEM.metadata,
  EcuProfileMixedOemPage.checkMixedOemProfile,
);
