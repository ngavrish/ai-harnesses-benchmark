import { EcuProfileSharedRateChangePage } from '../../../src/pages/EcuProfileSharedRateChangePage.js';
import { ECU_PROFILE_SHARED_RATE_CHANGE } from '../../../src/testdata/ecuProfileSharedRateChange.js';
import { test } from '../../../src/testdata/ecuProfileSharedRateChangeFixtures.js';

/**
 * AA-900290-001. Техник A в PUBLIC папке Cal ID F_SUPERDUTY_1112_67LCA меняет рейт-тег расшаренного
 * технику B профиля "AAT-REAL ECMTCM public" с "Unrated" на "Rate A" через столбец "Rate".
 * Expected results: 1.1 открывается дропдаун со всеми рейт-тегами; 2.1 открывается модальное окно
 * "Confirm CHANGING RATE" с иконками рейт-тегов "Unrated" и "Rate A"; 3.1 модальное окно закрывается;
 * 3.2 в столбце "Rate" отображается рейт-тег "Rate A" и его описание, если оно задано.
 */
test(
  ECU_PROFILE_SHARED_RATE_CHANGE.title,
  ECU_PROFILE_SHARED_RATE_CHANGE.metadata,
  EcuProfileSharedRateChangePage.checkSharedRateChangeConfirm,
);
