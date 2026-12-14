import { EcuProfileMakeFilterPage } from '../../../src/pages/EcuProfileMakeFilterPage.js';
import { ECU_PROFILE_MAKE_FILTER } from '../../../src/testdata/ecuProfileMakeFilter.js';
import { test } from '../../../src/testdata/ecuProfileMakeFilterFixtures.js';

/**
 * AA-900255-001. Техник A на вкладке "PUBLIC (N)" раздела "ECU Profiles" открывает фильтр
 * "Vehicle make", устанавливает "Ford", затем производителя Cal ID R672350BCA ("Dodge/Ram"),
 * открывает "DRAFT (M)" и выбирает тех же производителей.
 * Expected results: 1.1 открывается дропдаун с чекбоксами производителей машин; 2.1 таблица
 * содержит только папки Cal ID первого выбранного производителя; 3.1 таблица содержит только
 * папки Cal ID двух выбранных производителей; 4.1 на вкладке "DRAFT (M)" таблица также содержит
 * только папки Cal ID выбранных производителей.
 */
test(
  ECU_PROFILE_MAKE_FILTER.title,
  ECU_PROFILE_MAKE_FILTER.metadata,
  EcuProfileMakeFilterPage.checkMakeFilter,
);
