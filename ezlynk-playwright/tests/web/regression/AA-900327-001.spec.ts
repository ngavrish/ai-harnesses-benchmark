import { EcuProfileNestedFolderScrollPage } from '../../../src/pages/EcuProfileNestedFolderScrollPage.js';
import { ECU_PROFILE_NESTED_FOLDER_SCROLL } from '../../../src/testdata/ecuProfileNestedFolderScroll.js';
import { test } from '../../../src/testdata/ecuProfileNestedFolderScrollFixtures.js';

/**
 * AA-900327-001. Техник A открыл папку "AAT-REAL pub 5" в Cal ID F_SUPERDUTY_1112_67LCA на вкладке
 * "PUBLIC (N)" при уменьшенной высоте окна и прокручивает таблицу вниз. Expected results: 1.1 в видимой
 * области появляются следующие профили и подпапки без потери, дублирования или изменения порядка записей.
 */
test(
  ECU_PROFILE_NESTED_FOLDER_SCROLL.title,
  ECU_PROFILE_NESTED_FOLDER_SCROLL.metadata,
  EcuProfileNestedFolderScrollPage.checkNestedFolderScroll,
);
