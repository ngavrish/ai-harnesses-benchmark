import { EcuProfileInfoNotesPage } from '../../../src/pages/EcuProfileInfoNotesPage.js';
import { ECU_PROFILE_INFO_NOTES } from '../../../src/testdata/ecuProfileInfoNotes.js';
import { test } from '../../../src/testdata/ecuProfileInfoNotesFixtures.js';

/**
 * AA-900334-001. Техник A на вкладке INFO public-профиля "AAT-REAL ECMTCM public"
 * (Cal ID F_SUPERDUTY_1112_67LCA) вводит и сохраняет значения трёх пустых полей.
 * Expected results: 2.1 в "PUBLIC DESCRIPTION" отображается "AA-900334-public";
 * 4.1 в "PRIVATE COMMENTS" отображается "AA-900334-private";
 * 6.1 в "RELEASE NOTES" отображается "AA-900334-release".
 */
test(
  ECU_PROFILE_INFO_NOTES.title,
  ECU_PROFILE_INFO_NOTES.metadata,
  EcuProfileInfoNotesPage.checkInfoNotesSave,
);
