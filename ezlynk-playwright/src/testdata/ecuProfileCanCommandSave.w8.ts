import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900396-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900396-001: кнопка "Save" на шаге "3. Select repeat rate" создаёт CAN-команду. */
export const ECU_PROFILE_CAN_COMMAND_SAVE = {
  caseId: CASE_ID,
  title: 'Кнопка "Save" на шаге выбора repeat rate создаёт CAN-команду',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900396 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900396 CAN r${runLabel.repeat}`);
  },
  /** Имя и описание команды из кейса; команда живёт только в копии этого прогона. */
  commandName: 'AA-900396 cmd',
  commandDescription: 'AA-900396 description',
  /** Значения строки "Line 1" из Preconditions. */
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  step3Title: /^\s*3\. Select repeat rate\s*$/i,
  /** Вкладка после сохранения: копия была без команд, поэтому Y = 1. */
  savedCanTabText: /^\s*can commands \(1\)\s*$/i,
  saveButton: 'Save',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    step3: '1.1 Открывается шаг "3. Select repeat rate".',
    wizardClosed: '2.1 Визард создания CAN-команды закрывается.',
    canTabOpened: '2.2 Открывается вкладка "CAN COMMANDS (Y)" выбранного ECU-профиля.',
    rowAdded: '2.3 В таблице появляется строка "AA-900396 cmd" с введённым описанием.',
  },
};
