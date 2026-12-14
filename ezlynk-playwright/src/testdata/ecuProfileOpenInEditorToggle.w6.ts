import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900421-001';

/** Данные кейса AA-900421-001: "Open in Editor" вручную меняется для Draft и Public на шаге "6. Create as". */
export const ECU_PROFILE_OPEN_IN_EDITOR_TOGGLE = {
  caseId: CASE_ID,
  title: '"Open in Editor" вручную меняется для Draft и Public',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля шага 2 с меткой прогона; профиль не создаётся. */
  get profileName(): string {
    return createRunName('AA-900421 profile');
  },
  /** Класс отмеченного чекбокса (.icon) и выбранного переключателя (.dot). */
  checkedClass: /\bchecked\b/,
  /** Передача ECM-файла и прохождение визарда. */
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    switchedOff: '1.1 Чекбокс выключен; "DRAFT PROFILE" остаётся выбранным.',
    switchedOnDraft: '2.1 Чекбокс включён; "DRAFT PROFILE" остаётся выбранным.',
    autoOff: '3.1 Чекбокс автоматически выключен.',
    switchedOnPublic: '4.1 Чекбокс включён; "PUBLIC PROFILE" остаётся выбранным.',
  },
};
