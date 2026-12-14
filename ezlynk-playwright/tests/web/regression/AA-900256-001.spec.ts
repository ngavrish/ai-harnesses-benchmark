import { EcuProfileCalIdScrollPage } from '../../../src/pages/EcuProfileCalIdScrollPage.js';
import { ECU_PROFILE_CAL_ID_SCROLL } from '../../../src/testdata/ecuProfileCalIdScroll.js';
import { test } from '../../../src/testdata/ecuProfileCalIdScrollFixtures.js';

/**
 * AA-900256-001. Техник A на стартовой странице "ECU Profiles" прокручивает таблицу папок Cal ID
 * на вкладке "PUBLIC (N)", открывает "DRAFT (M)" и прокручивает её таблицу.
 * Expected results: 1.1 в видимой области появляются следующие папки Cal ID без изменения порядка
 * записей; 2.1 открывается вкладка "DRAFT (M)"; 3.1 в видимой области появляются следующие папки
 * Cal ID без потери или дублирования записей.
 */
test(
  ECU_PROFILE_CAL_ID_SCROLL.title,
  ECU_PROFILE_CAL_ID_SCROLL.metadata,
  EcuProfileCalIdScrollPage.checkCalIdScroll,
);
