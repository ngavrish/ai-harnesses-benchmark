const CASE_ID = 'AA-900521-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900521-001: в визарде замены профиля "Perform file corrections" переключается
 * независимо от ответа "Is this file OEM?".
 */
export const ECU_PROFILE_REPLACE_CORRECTIONS_TOGGLE = {
  caseId: CASE_ID,
  title: '"Perform file corrections" переключается независимо от OEM-значения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  options: { replace: 'Replace profile' },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
  },
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  api: {
    /** Полный список корня PUBLIC Cal ID: в корне больше 100 профилей и папок, таблица показывает 15. */
    publicProfiles: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=500&skip=0`,
  },
  /** Список корня PUBLIC бывает дольше 30 с. */
  listTimeoutMs: 180000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmOn: '1.1 Переключатель ECM включён, хотя "Is this file OEM?" остаётся равным "Yes".',
    tcmOff: '2.1 Переключатель TCM выключен, хотя "Is this file OEM?" остаётся равным "No".',
    tcmOnAgain: '3.1 Переключатель TCM снова включён.',
  },
};
