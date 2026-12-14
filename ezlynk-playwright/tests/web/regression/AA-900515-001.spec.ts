import { EcuProfileReplaceSharedPage } from '../../../src/pages/EcuProfileReplaceSharedPage.js';
import { ECU_PROFILE_REPLACE_SHARED } from '../../../src/testdata/ecuProfileReplaceShared.js';
import { test } from '../../../src/testdata/ecuProfileReplaceSharedFixtures.js';

/**
 * AA-900515-001. Техник A заменяет расшаренный технику B public-профиль из папки кейса существующим
 * профилем (пустые Release notes, без "Remove old profile after replacement"). Expected results:
 * 1.1 шаг "Confirm replacement"; 2.1 визард закрыт, открыто окно "Profile is replaced"; 3.1 окно
 * закрыто; 4.1 исходный профиль остался в папке владельца; 5.1 у техника B исходного профиля нет.
 * Preconditions и Cleanup — в фикстурах ecuProfileReplaceSharedFixtures.
 */
test(
  ECU_PROFILE_REPLACE_SHARED.title,
  ECU_PROFILE_REPLACE_SHARED.metadata,
  EcuProfileReplaceSharedPage.checkReplacedSharedProfile,
);
