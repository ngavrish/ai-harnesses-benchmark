import { EcuProfileCopySourcePage } from '../../../src/pages/EcuProfileCopySourcePage.js';
import { ECU_PROFILE_COPY_SOURCE } from '../../../src/testdata/ecuProfileCopySource.js';
import { test } from '../../../src/testdata/ecuProfileCopySourceFixtures.js';

/**
 * AA-900296-001. Техник A в папке Cal ID F_SUPERDUTY_1112_67LCA на вкладке DRAFT наводит курсор
 * на иконку копии профиля "AA-900296 copy <BENCH_VARIANT>" (замена "AAT-REAL AA-900675 copy"), нажимает
 * имя оригинала в тултипе, возвращается в DRAFT и наводит курсор на иконку копии
 * "AA-900296 derivative <BENCH_VARIANT>".
 * Expected results: 1.1 тултип "Derivative of AAT-REAL ECMTCM public", имя оригинала — ссылка;
 * 2.1 открыта вкладка "INFO" оригинального профиля; 4.1 тултип "Derivative of a deleted ECU profile".
 */
test(
  ECU_PROFILE_COPY_SOURCE.title,
  ECU_PROFILE_COPY_SOURCE.metadata,
  EcuProfileCopySourcePage.checkCopySourceTooltips,
);
