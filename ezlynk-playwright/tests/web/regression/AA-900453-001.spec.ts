import { DemoBinaryRequiredPage } from '../../../src/pages/DemoBinaryRequiredPage.js';
import { DEMO_BINARY_REQUIRED } from '../../../src/testdata/demoBinaryRequired.js';
import { test } from '../../../src/testdata/demoBinaryRequiredFixtures.js';

/**
 * AA-900453-001. Техник A в первой сессии на вкладке PUBLIC открывает 3dot строки Cal ID
 * F_SUPERDUTY_1112_67LCA > "View demo", проходит шаг 1, нажимает "Next" без выбора, выбирает
 * baseline-профиль A и нажимает "Next"; во второй сессии на вкладке DRAFT открывает "View demo".
 * Expected results: 1.1 дропдаун с "View demo"; 2.1 шаг "1. Review applicable vehicles" с шестью
 * нередактируемыми полями из строки Cal ID; 3.1 шаг "2. Select demo binary" с плашками;
 * 3.2 плашка A: название, дата, описание, "ECM" и "TCM"; 3.3 плашка B: название, дата, "ECM", без
 * описания и "TCM"; 4.1 ошибка "Please select a demo binary", шаг 2 остаётся; 5.1 голубая обводка
 * выбранной плашки; 6.1 шаг "3. Select configuration"; 7.1 дропдаун с "View demo" на вкладке DRAFT;
 * 8.1 шаг "1. Review applicable vehicles" с шестью нередактируемыми полями записанных значений.
 */
test(
  DEMO_BINARY_REQUIRED.title,
  DEMO_BINARY_REQUIRED.metadata,
  DemoBinaryRequiredPage.checkDemoBinaryRequired,
);
