import { ShareMailProfilesPage } from '../../../src/pages/ShareMailProfilesPage.js';
import { SHARE_MAIL_PROFILES } from '../../../src/testdata/shareMailProfiles.js';
import { test } from '../../../src/testdata/shareMailProfilesFixtures.js';

/**
 * AA-900095-001. Техник A расшаривает технику B профиль "AAT-REAL ECM only" (прогон 1), затем
 * "AAT-REAL ECM only" и "AAT-REAL ECMTCM public" (прогон 2) через "Share with technician";
 * техник B получает письмо, имена профилей в письме открывают страницы профилей (шаги 1–3).
 * Expected results (каждый пункт — отдельная проверка в ShareMailProfilesPage, в обоих прогонах):
 * 1.1, 2.1, 2.2, 2.3, 3.1. Preconditions и Cleanup — в фикстурах shareMailProfilesFixtures.
 */
test(
  SHARE_MAIL_PROFILES.title,
  SHARE_MAIL_PROFILES.metadata,
  ShareMailProfilesPage.checkShareMails,
);
