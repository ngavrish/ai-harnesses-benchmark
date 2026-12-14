import { EcuProfileSharedOwnerPage } from '../../../src/pages/EcuProfileSharedOwnerPage.js';
import { ECU_PROFILE_SHARED_OWNER } from '../../../src/testdata/ecuProfileSharedOwner.js';
import { test } from '../../../src/testdata/ecuProfileSharedOwnerFixtures.js';

/**
 * AA-900335-001. Техник A открывает вкладку INFO public-профиля "AAT-REAL B rated" Cal ID
 * F_SUPERDUTY_1112_67LCA, расшаренного ему техником B. Expected results: 1.1 между полями "Cal ID"
 * и "Source" отображается поле "Owner"; 1.2 поле "Owner" содержит "AAT-ECU Tech B".
 */
test(
  ECU_PROFILE_SHARED_OWNER.title,
  ECU_PROFILE_SHARED_OWNER.metadata,
  EcuProfileSharedOwnerPage.checkSharedProfileOwner,
);
