import { EcuProfileProprietaryPage } from '../../../src/pages/EcuProfileProprietaryPage.js';
import { ECU_PROFILE_PROPRIETARY } from '../../../src/testdata/ecuProfileProprietary.js';
import { test } from '../../../src/testdata/ecuProfileProprietaryFixtures.js';

/**
 * AA-900442-001. Техник A на шаге "3. Upload binary files" визарда создания ECU-профиля для Cal ID
 * F_SUPERDUTY_1112_67LCA с загруженными F1112C67E.bin и F1112C67T.bin выбирает "No" для ECM и TCM,
 * ECM Default и TCM Extended конфигурации, выключает "Open in Editor", создаёт профиль
 * "AA-900442 profile" и открывает его в ECU Editor из меню 3dot вкладки INFO.
 * Expected results: 1.1 для ECM автоматически включён "Perform file corrections"; 2.1 для TCM
 * автоматически включён "Perform file corrections"; 9.1 в "Profile type" две строки "Proprietary"
 * с плашками "ECM" и "TCM"; 9.2 "ECM configuration type" — "Default", "TCM configuration type" —
 * "Extended"; 10.1 в дропдауне есть "Open in Editor"; 11.1 в новой вкладке "ECU EDITOR" с именем
 * профиля в правом верхнем углу и плейсхолдером "To start editing, choose a map on the left".
 */
test(
  ECU_PROFILE_PROPRIETARY.title,
  ECU_PROFILE_PROPRIETARY.metadata,
  EcuProfileProprietaryPage.checkProprietaryProfiles,
);
