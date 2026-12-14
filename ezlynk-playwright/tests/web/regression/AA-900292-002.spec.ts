import { EcuProfileRateDescriptionChangePage } from '../../../src/pages/EcuProfileRateDescriptionChangePage.js';
import { ECU_PROFILE_RATE_DESCRIPTION_CHANGE } from '../../../src/testdata/ecuProfileRateDescriptionChange.js';
import { test } from '../../../src/testdata/ecuProfileRateDescriptionChangeFixtures.js';

/**
 * AA-900292-002. Техник A в PUBLIC папке Cal ID F_SUPERDUTY_1112_67LCA через дропдаун "Rate B" профиля
 * "AAT-REAL ECM only" и окно "RATE SETTINGS" заменяет описание "AA-900292-description-a" на
 * "AA-900292-description-b".
 * Expected results: 1.1 открывается дропдаун с тогглами рейт-тегов; 2.1 рядом с тогглом отображается
 * кнопка с иконкой карандаша; 3.1 открывается модальное окно "RATE SETTINGS" с полем "Description";
 * 5.1 модальное окно закрывается; 5.2 описание изменяется на "AA-900292-description-b" у всех
 * собственных ECU-профилей с этим рейт-тегом; 5.3 изменение отображается в дропдауне рейт-тегов,
 * в списке профилей Cal ID и на вкладке "INFO"; 5.4 для техника-получателя описание не отображается
 * и недоступно для редактирования.
 */
test(
  ECU_PROFILE_RATE_DESCRIPTION_CHANGE.title,
  ECU_PROFILE_RATE_DESCRIPTION_CHANGE.metadata,
  EcuProfileRateDescriptionChangePage.checkOwnerChangesRateDescription,
);
