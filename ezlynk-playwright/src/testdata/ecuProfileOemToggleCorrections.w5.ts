import { createRunName } from './runData.w5.js';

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
  /** Имя профиля в визарде (профиль не создаётся) с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900413 profile');
  },
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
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
