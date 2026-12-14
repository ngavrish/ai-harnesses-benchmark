import { EcuProfileBreadcrumbsPage } from '../../../src/pages/EcuProfileBreadcrumbsPage.js';
import { ECU_PROFILE_BREADCRUMBS } from '../../../src/testdata/ecuProfileBreadcrumbs.js';
import { test } from '../../../src/testdata/ecuProfileBreadcrumbsFixtures.js';

/**
 * AA-900328-001. Техник A открывает каждую вкладку public-профиля "AAT-REAL ECMTCM public", нажимает Cal ID
 * F_SUPERDUTY_1112_67LCA в хлебных крошках, открывает draft-профиль "AAT-REAL AA-900675 copy" и каждую его
 * вкладку, затем нажимает "Draft ECU Profiles". Expected results: 1.1 и 3.1 крошки на каждой вкладке;
 * 2.1 корневая public-папка Cal ID с обновлёнными крошками; 4.1 вкладка "DRAFT (M)" со всеми папками Cal ID.
 */
test(
  ECU_PROFILE_BREADCRUMBS.title,
  ECU_PROFILE_BREADCRUMBS.metadata,
  EcuProfileBreadcrumbsPage.checkProfileBreadcrumbs,
);
