import { EcuProfileCopyAvailabilityPage } from '../../../src/pages/EcuProfileCopyAvailabilityPage.js';
import { ECU_PROFILE_COPY_AVAILABILITY } from '../../../src/testdata/ecuProfileCopyAvailability.js';
import { test } from '../../../src/testdata/ecuProfileCopyAvailabilityFixtures.js';

/**
 * AA-900304-001. Техник A наводит курсор на собственный public-профиль "AAT-REAL ECMTCM 1",
 * расшаренный техником B public-профиль "AAT-REAL B rated" и OEM-профиль "AA-900304 OEM" в папке
 * Cal ID F_SUPERDUTY_1112_67LCA вкладки "PUBLIC (N)", затем на собственный draft-профиль
 * "AAT-REAL AA-900675 copy" в той же папке Cal ID вкладки "DRAFT (M)" и нажимает у каждого кнопку 3dot.
 * Expected results (каждый пункт — отдельная проверка в EcuProfileCopyAvailabilityPage):
 * 1.1 рядом с записью отображается кнопка с иконкой 3dot; 2.1 опция "Copy" отображается для
 * редактируемых собственных и расшаренных public- и draft-профилей и отсутствует у OEM-профиля.
 * Preconditions и Cleanup — в фикстуре ecuProfileCopyAvailabilityFixtures.
 */
test(
  ECU_PROFILE_COPY_AVAILABILITY.title,
  ECU_PROFILE_COPY_AVAILABILITY.metadata,
  EcuProfileCopyAvailabilityPage.checkCopyOption,
);
