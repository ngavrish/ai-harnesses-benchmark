import { DemoNoBaselinesPage } from '../../../src/pages/DemoNoBaselinesPage.js';
import { DEMO_NO_BASELINES } from '../../../src/testdata/demoNoBaselines.js';
import { test } from '../../../src/testdata/demoNoBaselinesFixtures.js';

/**
 * AA-900454-001. Техник A для Cal ID AC_600_2327 без baseline-профилей в первой вкладке (корень
 * PUBLIC) и во второй вкладке (подпапка DRAFT) нажимает "+ New" → "View demo" → "Next" → "Finish".
 * Expected results: 1.1 дропдаун с "View demo"; 2.1 шаг "1. Review applicable vehicles" с шестью
 * нередактируемыми полями значений Cal ID; 3.1 шаг "2. Select demo binary" с плейсхолдером
 * "No matching default profiles available" и кнопкой "Finish"; 4.1 визард закрывается без demo-профиля
 * и ECU Editor, остаётся корень Cal ID на вкладке PUBLIC; 5.1 дропдаун с "View demo"; 6.1 шаг
 * "1. Review applicable vehicles" с нередактируемыми значениями; 7.1 плейсхолдер и "Finish";
 * 8.1 визард закрывается без demo-профиля и ECU Editor, остаётся подпапка на вкладке DRAFT.
 */
test(
  DEMO_NO_BASELINES.title,
  DEMO_NO_BASELINES.metadata,
  DemoNoBaselinesPage.checkNoBaselinesFinish,
);
