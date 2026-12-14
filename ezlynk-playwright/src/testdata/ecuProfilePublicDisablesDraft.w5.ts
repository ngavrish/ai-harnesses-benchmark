import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900420-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900420-001: выбор "PUBLIC PROFILE" отключает Draft и "Open in Editor". */
export const ECU_PROFILE_PUBLIC_DISABLES_DRAFT = {
  caseId: CASE_ID,
  title: 'Выбор "PUBLIC PROFILE" отключает Draft и "Open in Editor"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля в визарде (профиль не создаётся) с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900420 profile');
  },
  calId: CAL_ID,
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicSelected: '1.1 Тоггл "PUBLIC PROFILE" выбран, а "DRAFT PROFILE" отключён.',
    editorUnchecked: '1.2 Чекбокс "Open in Editor" отключён.',
  },
};
