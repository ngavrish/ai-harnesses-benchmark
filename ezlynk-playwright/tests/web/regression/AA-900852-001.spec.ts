import { NewShareCalIdChoicePage } from '../../../src/pages/NewShareCalIdChoicePage.js';
import { NEW_SHARE_CAL_ID_CHOICE } from '../../../src/testdata/newShareCalIdChoice.js';
import { test } from '../../../src/testdata/newShareCalIdChoiceFixtures.js';

/**
 * AA-900852-001. Техник A на вкладке "SHARED BY ME" страницы "Sharing To Techs" нажимает "New share",
 * вводит Email техника B, нажимает "Next" и открывает выбор Cal ID.
 * Expected results:
 * 1.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".
 * 4.1 Можно выбрать каждый Cal ID, для которого есть профиль, доступный для шаринга, — F_SUPERDUTY_1112_67LCA и R672350BCA.
 * Preconditions (фикстура): вход техником A; Cal ID кейса, которых нет в available/calIds техника B,
 * получают public-копию кейса (3dot Copy → DRAFT → Publish); стартовая вкладка "SHARED BY ME".
 * Cleanup (фикстура): визард закрывается без шары (на шаге выбора Cal ID нет Cancel — Escape)
 * с подтверждением "CANCEL SHARING" → Yes;
 * копии кейса этого варианта удаляются.
 */
test(
  NEW_SHARE_CAL_ID_CHOICE.title,
  NEW_SHARE_CAL_ID_CHOICE.metadata,
  NewShareCalIdChoicePage.checkEachCalIdSelectable,
);
