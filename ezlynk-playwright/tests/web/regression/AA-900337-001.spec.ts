import { EcuProfileRateDescriptionEditPage } from '../../../src/pages/EcuProfileRateDescriptionEditPage.js';
import { ECU_PROFILE_RATE_DESCRIPTION_EDIT } from '../../../src/testdata/ecuProfileRateDescriptionEdit.js';
import { test } from '../../../src/testdata/ecuProfileRateDescriptionEditFixtures.js';

/**
 * AA-900337-001. Техник A на вкладке INFO собственного профиля "AAT-REAL ECM only" (расшарен
 * технику B) открывает дропдаун рейт-тегов, наводит курсор на тоггл, открывает "RATE SETTINGS",
 * вводит "AA-900337-description-a" и сохраняет; проверяет второй собственный профиль
 * "AAT-REAL ECMTCM public" с тем же тегом, затем входит техником B и открывает свою копию профиля.
 * Expected results: 1.1 открывается дропдаун с тогглами; 2.1 видна кнопка с карандашом;
 * 3.1 открывается "RATE SETTINGS"; 5.1 окно закрывается; 5.2 описание у всех собственных
 * профилей с тегом; 5.3 получателю описание не отображается и недоступно для редактирования.
 */
test(
  ECU_PROFILE_RATE_DESCRIPTION_EDIT.title,
  ECU_PROFILE_RATE_DESCRIPTION_EDIT.metadata,
  EcuProfileRateDescriptionEditPage.checkOwnerAddsRateDescription,
);
