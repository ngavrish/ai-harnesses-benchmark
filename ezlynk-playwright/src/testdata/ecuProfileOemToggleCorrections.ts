import { createRunName } from './runData.js';

const CASE_ID = 'AA-900413-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900413-001: "Perform file corrections" переключается независимо от OEM-тоггла. */
export const ECU_PROFILE_OEM_TOGGLE_CORRECTIONS = {
  caseId: CASE_ID,
  title: '"Perform file corrections" переключается независимо от OEM-тоггла',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя профиля в визарде (профиль не создаётся) с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900413 profile');
  },
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
  },
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  api: {
    /** Полный список корня PUBLIC Cal ID: в корне больше 100 профилей и папок, таблица показывает 15. */
    publicProfiles: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=500&skip=0`,
  },
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    switchOnYes: '1.1 Переключатель включён; "Yes" остаётся выбранным.',
    switchOffYes: '2.1 Переключатель выключен; "Yes" остаётся выбранным.',
    switchOnNo: '3.1 Переключатель автоматически включён.',
    switchOffNo: '4.1 Переключатель выключен; "No" остаётся выбранным.',
  },
};
