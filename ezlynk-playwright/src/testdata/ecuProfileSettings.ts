import { createRunName } from './runData.js';

const CASE_ID = 'AA-900698-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900698-001: опция "Profile settings" меню профиля ECU Editor доступна только
 * для draft-профилей ECM+TCM; снятие "TCM file" не меняет мапы и меняет только плашки профиля.
 */
export const ECU_PROFILE_SETTINGS = {
  caseId: CASE_ID,
  title:
    '"Profile settings" доступны только для draft-профилей ECM+TCM, смена ресурсных файлов меняет только плашки профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Публичный источник draft-профиля (общие данные стенда: только открывается и копируется). */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Public-профиль шагов 8–9 (общие данные стенда: только открывается). */
  publicProfileName: 'AAT-REAL ECMTCM public',
  /** Имя draft-профиля из кейса с меткой прогона: копии параллельных прогонов не пересекаются. */
  copyName: createRunName('AA-900698 draft'),
  menu: {
    toggle: '.ecu-editor-main-menu .dropdown-toggle',
    items: '.ecu-editor-main-menu .dropdown-menu li',
    /** Пункт, который есть в меню любого профиля: по нему видно, что меню открылось. */
    alwaysPresent: 'Profile info',
    profileSettings: 'Profile settings',
  },
  settingsModal: {
    host: '.modal-dialog',
    /** Заголовок окна (в DOM — верхний регистр). */
    title: 'PROFILE SETTINGS',
    section: 'SELECT RESOURCE FILES',
    ecmCheckbox: '#include-ecm',
    tcmCheckbox: '#include-tcm',
    tcmLabel: 'label[for="include-tcm"]',
    saveButton: 'Save',
  },
  /** Плашки строки draft-профиля до и после снятия "TCM file". */
  badgesBefore: ['ECM', 'TCM'],
  badgesAfter: ['ECM'],
  api: {
    profile: '/api/ECUProfile/',
    /** Сохранение окна "PROFILE SETTINGS": `/api/ECUProfileMaps/<id>/SetSetings/` (так на стенде). */
    settingsSuffix: '/SetSetings/',
    profileMaps: '/api/ECUProfileMaps/',
  },
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
  },
  apiTimeoutMs: 120000,
  editorTimeoutMs: 120000,
  /** Copy-редактор, draft-редактор дважды и public-редактор открываются по очереди. */
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    settingsOption: '3.1 Опция "Profile settings" доступна только для draft-профилей ECM+TCM.',
    mapsUnchanged: '6.1 Доступность мап не изменилась.',
    onlyBadges: '7.1 У профиля в списке профилей изменились только плашки.',
    noSettingsOption: '9.1 Опция "Profile settings" недоступна.',
  },
};
