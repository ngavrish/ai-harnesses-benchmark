import { EcuProfileRateDescriptionPage } from '../../../src/pages/EcuProfileRateDescriptionPage.js';
import { ECU_PROFILE_RATE_DESCRIPTION } from '../../../src/testdata/ecuProfileRateDescription.js';
import { test } from '../../../src/testdata/ecuProfileRateDescriptionFixtures.js';

/**
 * AA-900336-001. Техник A смотрит поле "Rate" на вкладке INFO собственного профиля
 * "AAT-REAL pub 5", затем профиля "AAT-REAL B rated", расшаренного ему техником B.
 * Expected results: 1.1 у собственного профиля отображаются плашка рейт-тега и плашка
 * его описания; 2.1 у расшаренного профиля отображается плашка рейт-тега; 2.2 плашка
 * описания рейт-тега не отображается.
 */
test(
  ECU_PROFILE_RATE_DESCRIPTION.title,
  ECU_PROFILE_RATE_DESCRIPTION.metadata,
  EcuProfileRateDescriptionPage.checkRateDescriptionOwnerOnly,
);
