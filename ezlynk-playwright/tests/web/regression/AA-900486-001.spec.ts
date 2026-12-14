import { EcuProfileRenameValidationPage } from '../../../src/pages/EcuProfileRenameValidationPage.js';
import { ECU_PROFILE_RENAME_VALIDATION } from '../../../src/testdata/ecuProfileRenameValidation.js';
import { test } from '../../../src/testdata/ecuProfileRenameValidationFixtures.js';

/**
 * AA-900486-001. Техник A на вкладке INFO своего public-профиля "AAT-REAL pub 5" открывает 3dot → "Rename",
 * очищает поле "Name" и нажимает "Save", затем вводит имя второго своего профиля "AAT-REAL pub 3"
 * (засеянный профиль того же Cal ID) и снова нажимает "Save"; оба раза по иконке (!) читает тултип.
 * Expected results: 1.1 дропдаун с "Rename"; 2.1 окно "RENAME PROFILE"; 3.1 поле пустое; 4.1 иконка (!),
 * окно открыто, имя не изменилось; 5.1 тултип "Please specify a name"; 6.1 поле содержит имя второго
 * профиля; 7.1 иконка (!), окно открыто, имя не изменилось; 8.1 тултип "Name already exists".
 */
test(
  ECU_PROFILE_RENAME_VALIDATION.title,
  ECU_PROFILE_RENAME_VALIDATION.metadata,
  EcuProfileRenameValidationPage.checkRenameValidation,
);
