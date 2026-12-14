import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900386-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900386-001: первая строка CAN-команды содержит редактируемые поля данных. */
export const ECU_PROFILE_CAN_FIRST_LINE_FIELDS = {
  caseId: CASE_ID,
  title: 'Первая строка CAN-команды содержит редактируемые поля данных',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной draft-копии "AA-900386 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900386 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса; команда не сохраняется. */
  commandName: 'AA-900386 cmd',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  lineNumber: /^\s*Line 1\s*$/,
  lineNumberText: 'Line 1',
  emptyValue: /^$/,
  /** Заголовки столбцов строки: пустой столбец названия, Arb id, byte 1–8, Comment. */
  columns: [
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
  arbIdColumn: 'Arb id',
  arbId: '7E0',
  /** Значения "byte 1"–"byte 8" по порядку. */
  bytes: [
    { column: 'byte 1', value: '01' },
    { column: 'byte 2', value: '02' },
    { column: 'byte 3', value: '03' },
    { column: 'byte 4', value: '04' },
    { column: 'byte 5', value: '05' },
    { column: 'byte 6', value: '06' },
    { column: 'byte 7', value: '07' },
    { column: 'byte 8', value: '08' },
  ],
  /** Число полей значений строки: Arb id и восемь byte. */
  valueFieldCount: 9,
  comment: 'AA-900386 line',
  commentText: /^\s*AA-900386 line\s*$/,
  /** Элементы, через которые ячейку можно было бы редактировать. */
  editableSelector: 'input, textarea, [contenteditable="true"]',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    step2: '1.1 Открывается шаг "2. Add command" с одной строкой "Line 1".',
    columns:
      '1.2 Строка содержит пустой столбец названия, "Arb id", "byte 1", "byte 2", "byte 3", "byte 4", "byte 5", "byte 6", "byte 7", "byte 8" и "Comment".',
    arbId: '2.1 Поле "Arb id" отображает введённое значение.',
    bytes: '3.1 Поля "byte 1"–"byte 8" отображают введённые значения "01"–"08".',
    comment:
      '4.1 Поле "Comment" отображает введённый комментарий; название "Line 1" остаётся нередактируемым.',
  },
};
