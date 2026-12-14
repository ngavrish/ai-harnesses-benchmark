import { EcuProfileReplacePickerPage } from '../../../src/pages/EcuProfileReplacePickerPage.js';
import { ECU_PROFILE_REPLACE_PICKER } from '../../../src/testdata/ecuProfileReplacePicker.js';
import { test } from '../../../src/testdata/ecuProfileReplacePickerFixtures.js';

/**
 * AA-900510-001. Техник A открывает "Replace profile" → "Choose from existing profiles" для public-профиля
 * без подходящих профилей и для свежего Unrated-профиля с длинным списком подходящих. Expected results:
 * 1.1 дропдаун с "Replace profile"; 2.1 шаг "1. Choose replacement option", выбран "Create a new profile",
 * второй тоггл показывает 0 профилей; 3.1 выбран "Choose from existing profiles"; 4.1 шаг
 * "2. Select replacement profile" с плейсхолдером и кнопкой "Finish"; 5.1 визард закрыт, первый профиль
 * не заменён; 6.1 вкладка "INFO" второго профиля; 7.1 дропдаун с "Replace profile"; 8.1 шаг
 * "1. Choose replacement option"; 9.1 выбран "Choose from existing profiles"; 10.1 шаг
 * "2. Select replacement profile", Current profile — второй профиль, Replace with — подходящие профили;
 * 11.1 ошибка "Please specify replacement profile", шаг не меняется; 12.1 у длинного списка есть
 * вертикальный скролл; 13.1 выбранный профиль отмечен галочкой; 14.1 шаг "3. Add release notes",
 * поле предзаполнено release notes выбранного профиля.
 */
test(
  ECU_PROFILE_REPLACE_PICKER.title,
  ECU_PROFILE_REPLACE_PICKER.metadata,
  EcuProfileReplacePickerPage.checkReplacePicker,
);
