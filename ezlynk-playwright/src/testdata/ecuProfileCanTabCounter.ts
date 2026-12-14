import { createRunName } from './runData.js';
const CASE_ID = 'AA-900372-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900372-001: счётчик вкладки "CAN COMMANDS (Y)" равен количеству CAN-команд. */
export const ECU_PROFILE_CAN_TAB_COUNTER = {
  caseId: CASE_ID,
  title: 'Счётчик вкладки "CAN COMMANDS (Y)" равен количеству CAN-команд',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя собственной копии без CAN-команд ("CAN-EMPTY-372") с меткой прогона и номером повтора. */
  get emptyProfileName(): string {
    return createRunName(`CAN-EMPTY-372 r${runLabel.repeat}`);
  },
  /** Имя собственной копии с двумя CAN-командами ("CAN-TWO-372") с меткой прогона и номером повтора. */
  get twoProfileName(): string {
    return createRunName(`CAN-TWO-372 r${runLabel.repeat}`);
  },
  deleteOption: 'Delete',
  commands: [
    { name: 'AA-900372 cmd 1', description: 'AA-900372 description 1' },
    { name: 'AA-900372 cmd 2', description: 'AA-900372 description 2' },
  ],
  emptyCount: 0,
  twoCount: 2,
  emptyTabText: /^\s*can commands \(0\)\s*$/i,
  twoTabText: /^\s*can commands \(2\)\s*$/i,
  routes: {
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    empty:
      '1.1 В названии вкладки отображается счётчик 0, равный количеству CAN-команд профиля "CAN-EMPTY-372".',
    two: '3.1 В названии вкладки отображается счётчик 2, равный количеству строк CAN-команд профиля "CAN-TWO-372".',
  },
};
