import { SharedAddUsesGroupPage } from '../../../src/pages/SharedAddUsesGroupPage.js';
import { SHARED_ADD_USES_GROUP } from '../../../src/testdata/sharedAddUsesGroup.js';
import { test } from '../../../src/testdata/sharedAddUsesGroupFixtures.js';

/**
 * AA-900872-001. Техник A на экране отдельной шары Cal ID F_SUPERDUTY_1112_67LCA (вкладка "SHARED BY ME",
 * запись техника B) нажимает "Add uses" в строке группы "Unrated", вводит 3 и нажимает "Submit".
 * Expected results (проверка в SharedAddUsesGroupPage): 1.1, 3.1, 3.2.
 * Preconditions и Cleanup — в фикстуре sharedAddUsesGroupFixtures.
 */
test(
  SHARED_ADD_USES_GROUP.title,
  SHARED_ADD_USES_GROUP.metadata,
  SharedAddUsesGroupPage.checkAddUsesGroup,
);
