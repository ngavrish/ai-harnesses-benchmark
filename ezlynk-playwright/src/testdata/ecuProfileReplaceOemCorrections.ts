const CASE_ID = 'AA-900520-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900520-001: в визарде замены профиля выбор OEM задаёт начальное состояние
 * "Perform file corrections".
 */
export const ECU_PROFILE_REPLACE_OEM_CORRECTIONS = {
  caseId: CASE_ID,
  title: 'В визарде замены профиля выбор OEM задаёт начальное состояние "Perform file corrections"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  replaceOption: 'Replace profile',
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
  },
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmYes:
      '1.1 Тоггл "Yes" выбран, а переключатель "Perform file corrections" в ECM-блоке остаётся выключенным.',
    tcmNo:
      '2.1 Тоггл "No" выбран, а переключатель "Perform file corrections" в TCM-блоке автоматически включается.',
  },
};
