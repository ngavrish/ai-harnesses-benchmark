import { EcuProfileManageTiersAccessPage } from '../../../src/pages/EcuProfileManageTiersAccessPage.js';
import { ECU_PROFILE_MANAGE_TIERS_ACCESS } from '../../../src/testdata/ecuProfileManageTiersAccess.js';
import { test } from '../../../src/testdata/ecuProfileManageTiersAccessFixtures.js';

/**
 * AA-900695-001. Техник A открывает в ECU Editor собственный профиль "AAT-REAL ECMTCM 1" и профиль
 * "AAT-REAL B rated", расшаренный техником B, и открывает меню профиля кнопкой с его именем.
 * Expected results (отдельные проверки с номером пункта в названии шага):
 * 1.1 профиль открыт в ECU Editor;
 * 2.1 в меню профиля доступна опция "Manage tiers";
 * 3.1 профиль открыт в ECU Editor;
 * 4.1 в меню профиля опция "Manage tiers" недоступна.
 * Preconditions (фикстура): вход техником A, вход техником B в отдельной сессии браузера, поиск
 * профилей кейса по имени на вкладке PUBLIC; стартовая страница "ECU Profiles".
 * Cleanup (фикстура): закрытие ECU Editor без сохранения и сессии техника B.
 */
test(
  ECU_PROFILE_MANAGE_TIERS_ACCESS.title,
  ECU_PROFILE_MANAGE_TIERS_ACCESS.metadata,
  EcuProfileManageTiersAccessPage.checkManageTiersAccess,
);
