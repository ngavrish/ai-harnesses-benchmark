import { EcuProfileRenamePage } from '../../../src/pages/EcuProfileRenamePage.js';
import { ECU_PROFILE_RENAME } from '../../../src/testdata/ecuProfileRename.js';
import { test } from '../../../src/testdata/ecuProfileRenameFixtures.js';

/**
 * AA-900485-001. Техник A в корне Cal ID F_SUPERDUTY_1112_67LCA на вкладке PUBLIC переименовывает
 * свой профиль через 3dot строки → "Rename" в уникальное имя, затем на вкладке "INFO" через
 * 3dot → "Rename" сохраняет имя без изменений.
 * Профиль кейса — собственная public-копия "AAT-REAL pub 5" с меткой варианта: общий
 * "AAT-REAL pub 5" служит источником копий параллельным вариантам и не переименовывается.
 * Expected results: 1.1 дропдаун с "Rename"; 2.1 окно "RENAME PROFILE" с текущим именем;
 * 3.1 поле содержит новое имя; 4.1 окно закрыто, новое имя в таблице; 5.1 вкладка "INFO"
 * с новым именем; 6.1 дропдаун с "Rename"; 7.1 окно с новым именем; 8.1 окно закрыто, имя не изменилось.
 */
test(
  ECU_PROFILE_RENAME.title,
  ECU_PROFILE_RENAME.metadata,
  EcuProfileRenamePage.checkRenameUniqueAndUnchanged,
);
