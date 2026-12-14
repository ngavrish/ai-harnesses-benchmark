import { ReshareTierChangePage } from '../../../src/pages/ReshareTierChangePage.js';
import { RESHARE_TIER_CHANGE } from '../../../src/testdata/reshareTierChange.js';
import { test } from '../../../src/testdata/reshareTierChangeFixtures.js';

/**
 * AA-900490-001. Техник B с "Basic access" к профилю "AAT-REAL ECMTCM public" видит плейсхолдер
 * в ECU Editor; техник A повторно шарит ему профиль с "Full access" и "Add uses:" 0 (шаги 1–12).
 * Expected results (каждый пункт — отдельная проверка в ReshareTierChangePage):
 * 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, 7.1, 8.1, 9.1, 10.1, 11.1, 12.1.
 * Preconditions и Cleanup — в фикстурах reshareTierChangeFixtures: техник A шарит профиль с "Basic access",
 * записав тир с галочкой; техник B (после выбора портала "Access now") записывает число профилей корня Cal ID;
 * Cleanup повторной шарой возвращает записанный тир. Остаток uses читается во время прогона: его меняют
 * другие варианты на общем стенде.
 */
test(
  RESHARE_TIER_CHANGE.title,
  RESHARE_TIER_CHANGE.metadata,
  ReshareTierChangePage.checkReshareChangesTier,
);
