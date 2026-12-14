import { createRunName } from './runData.js';
const CASE_ID = 'AA-900403-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900403-001: ссылка "Edit lines" открывает редактор всех строк CAN-команды. */
export const ECU_PROFILE_CAN_EDIT_COMMAND_LINES = {
  caseId: CASE_ID,
  title: 'Ссылка "Edit lines" открывает редактор всех строк CAN-команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900403 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900403 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса; команда живёт только в копии этого прогона. */
  commandName: 'AA-900403 cmd',
  emptyValue: '',
  /** Строки команды из Preconditions: название, Arb id, byte 1; незаполненные байты — "00". */
  lines: [
    { name: 'Line 1', arbId: '7E0', byte1: '01' },
    { name: 'Line 2', arbId: '7E1', byte1: '02' },
  ],
  arbIdColumn: 'Arb id',
  byte1Column: 'byte 1',
  /** Значение незаполненного байта строки. */
  emptyByte: '00',
  /** Число байт-столбцов строки. */
  byteCount: 8,
  /** Заголовки столбцов редактора строк: пустой столбец названия, Arb id, byte 1–8, Comment. */
  columnHeaders: [
    '',
    'Arb id',
    'byte 1',
    'byte 2',
    'byte 3',
    'byte 4',
    'byte 5',
    'byte 6',
    'byte 7',
    'byte 8',
    'Comment',
  ],
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  step3Title: /^\s*3\. Select repeat rate\s*$/i,
  saveButton: 'Save',
  cancelButton: 'Cancel',
  /** Вкладка после сохранения единственной команды. */
  canTabText: /^\s*can commands \(1\)\s*$/i,
  /** Заголовок модального окна редактора строк. */
  modalTitle: /^\s*edit command lines\s*$/i,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened:
      '1.1 Открывается модальное окно "EDIT COMMAND LINES" со всеми строками CAN-команды.',
    columns:
      '1.2 Каждая строка содержит пустой столбец названия, "Arb id", "byte 1", "byte 2", "byte 3", "byte 4", "byte 5", "byte 6", "byte 7", "byte 8" и "Comment".',
    editable: '1.3 Все столбцы, кроме столбца названия строки, доступны для редактирования.',
  },
};
