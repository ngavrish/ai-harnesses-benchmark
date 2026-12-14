import { EcuProfileReshareUsesPage } from '../../../src/pages/EcuProfileReshareUsesPage.js';
import { ECU_PROFILE_RESHARE_USES } from '../../../src/testdata/ecuProfileReshareUses.js';
import { test } from '../../../src/testdata/ecuProfileReshareUsesFixtures.js';

/**
 * AA-900889-001. Техник A запоминает uses рейт-тега "Unrated" на экране шары Cal ID
 * F_SUPERDUTY_1112_67LCA техника B, удаляет эту шару ("Delete share" → "Delete") и пересоздаёт её
 * через "New share" с теми же профилями и "Add uses:" 0 (шаги 1–3).
 * Expected results (проверка в EcuProfileReshareUsesPage): 3.1.
 * Preconditions и Cleanup — в фикстуре ecuProfileReshareUsesFixtures.
 */
test(
  ECU_PROFILE_RESHARE_USES.title,
  ECU_PROFILE_RESHARE_USES.metadata,
  EcuProfileReshareUsesPage.checkUsesRestored,
);
