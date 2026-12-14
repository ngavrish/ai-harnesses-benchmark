import { EcuProfileOwnerFilterPage } from '../../../src/pages/EcuProfileOwnerFilterPage.w1.js';
import { ECU_PROFILE_OWNER_FILTER } from '../../../src/testdata/ecuProfileOwnerFilter.w1.js';
import { test } from '../../../src/testdata/ecuProfileOwnerFilterFixtures.w1.js';

/**
 * AA-900281-001. Техник A на странице папки Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC выбирает
 * в контроле "Owner" пункты "Shared with me" и "Created by me", затем "Shared with me" во второй
 * папке Cal ID R672350BCA, и повторяет то же на вкладке DRAFT.
 * Expected results: 2.1 только расшаренные технику профили и все папки; 3.1 только собственные
 * профили и все папки; 4.1 плейсхолдер "No ECU Profiles to display"; 5.1 те же правила на DRAFT.
 */
test(
  ECU_PROFILE_OWNER_FILTER.title,
  ECU_PROFILE_OWNER_FILTER.metadata,
  EcuProfileOwnerFilterPage.checkOwnerFilter,
);
