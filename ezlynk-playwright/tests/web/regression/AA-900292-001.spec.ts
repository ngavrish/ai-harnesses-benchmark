import { EcuProfileRateDescriptionAddPage } from '../../../src/pages/EcuProfileRateDescriptionAddPage.w2.js';
import { ECU_PROFILE_RATE_DESCRIPTION_ADD } from '../../../src/testdata/ecuProfileRateDescriptionAdd.js';
import { test } from '../../../src/testdata/ecuProfileRateDescriptionAddFixtures.w2.js';

/**
 * AA-900292-001. Техник A в PUBLIC папке Cal ID F_SUPERDUTY_1112_67LCA через дропдаун "Rate B" профиля
 * "AAT-REAL ECM only" и окно "RATE SETTINGS" задаёт описание "AA-900292-description-a".
 * Expected results: 1.1 открывается дропдаун с тогглами рейт-тегов; 2.1 рядом с тогглом отображается
 * кнопка с иконкой карандаша; 3.1 открывается модальное окно "RATE SETTINGS" с полем "Description";
 * 5.1 модальное окно закрывается; 5.2 описание отображается у всех собственных ECU-профилей с этим
 * рейт-тегом; 5.3 изменение отображается в дропдауне рейт-тегов, в списке профилей Cal ID и на
 * вкладке "INFO"; 5.4 для техника-получателя описание не отображается и недоступно для редактирования.
 */
test(
  ECU_PROFILE_RATE_DESCRIPTION_ADD.title,
  ECU_PROFILE_RATE_DESCRIPTION_ADD.metadata,
  EcuProfileRateDescriptionAddPage.checkOwnerAddsRateDescription,
);
