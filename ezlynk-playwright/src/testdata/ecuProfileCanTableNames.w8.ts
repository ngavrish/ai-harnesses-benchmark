import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900379-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900379-001: таблица CAN-команд показывает счётчик, названия и описания. */
export const ECU_PROFILE_CAN_TABLE_NAMES = {
  caseId: CASE_ID,
  title: 'Таблица CAN-команд показывает счётчик, названия и описания',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной draft-копии "AA-900379 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900379 CAN r${runLabel.repeat}`);
  },
  commands: [
    { name: 'AA-900379 cmd 1', description: 'AA-900379 description 1' },
    { name: 'AA-900379 cmd 2', description: 'AA-900379 description 2' },
    { name: 'AA-900379 cmd 3', description: 'AA-900379 description 3' },
  ],
  caseCanTabText: /^\s*can commands \(3\)\s*$/i,
  /** Непустые заголовки столбцов таблицы в нижнем регистре (верхний регистр рисует CSS). */
  columns: ['command name', 'description'],
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tabOpened: '1.1 Открывается вкладка "CAN COMMANDS (3)".',
    columns: '1.2 Таблица содержит столбцы "Command Name" и "Description".',
    commands:
      '1.3 В таблице отображаются три CAN-команды: "AA-900379 cmd 1" — "AA-900379 description 1", "AA-900379 cmd 2" — "AA-900379 description 2", "AA-900379 cmd 3" — "AA-900379 description 3".',
  },
};
