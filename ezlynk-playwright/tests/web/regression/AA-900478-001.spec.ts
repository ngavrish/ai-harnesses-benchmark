import { EcuProfileCopyOpenEditorPage } from '../../../src/pages/EcuProfileCopyOpenEditorPage.js';
import { ECU_PROFILE_COPY_OPEN_EDITOR } from '../../../src/testdata/ecuProfileCopyOpenEditor.js';
import { test } from '../../../src/testdata/ecuProfileCopyOpenEditorFixtures.js';

/**
 * AA-900478-001. Техник A в корне PUBLIC Cal ID F_SUPERDUTY_1112_67LCA копирует свой профиль
 * "AAT-REAL pub 5", не меняя включённый по умолчанию чекбокс "Open in editor"; копия открывается
 * в ECU Editor в новой вкладке.
 * Expected results: 1.1 дропдаун с "Copy"; 2.1 окно "Create a copy", чекбокс включён;
 * 3.1 новая вкладка "ECU EDITOR"; 3.2 плейсхолдер "To start editing, choose a map on the left";
 * 3.3 имя копии в правом верхнем углу.
 */
test(
  ECU_PROFILE_COPY_OPEN_EDITOR.title,
  ECU_PROFILE_COPY_OPEN_EDITOR.metadata,
  EcuProfileCopyOpenEditorPage.checkCopyOpensInEditor,
);
