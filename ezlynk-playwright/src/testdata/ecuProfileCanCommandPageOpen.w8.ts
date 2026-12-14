import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900397-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900397-001: название CAN-команды открывает страницу с данными и строками команды. */
export const ECU_PROFILE_CAN_COMMAND_PAGE_OPEN = {
  caseId: CASE_ID,
  title: 'Название CAN-команды открывает страницу с данными и строками команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900397 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900397 CAN r${runLabel.repeat}`);
  },
  /** Имя и описание команды из кейса; команда живёт только в копии этого прогона. */
  commandName: 'AA-900397 cmd',
  commandDescription: 'AA-900397 description',
  /** Значения строки "Line 1" из Preconditions. */
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  /** Интервал, оставленный выбранным на шаге 3. */
  repeatRate: 'None',
  /** Код строки команды на её странице: Arb id и 8 байт, незаполненные байты — "00". */
  lineCode: '7E0 01 00 00 00 00 00 00 00',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  step3Title: /^\s*3\. Select repeat rate\s*$/i,
  saveButton: 'Save',
  /** Вкладка после сохранения единственной команды. */
  canTabText: /^\s*can commands \(1\)\s*$/i,
  /** Заголовки блоков страницы команды (в DOM нижний регистр, верхний — CSS). */
  blockTitles: {
    commandName: /^\s*command name\s*$/i,
    repeatRate: /^\s*repeat rate\s*$/i,
    description: /^\s*description\s*$/i,
    commandLines: /^\s*command lines\s*$/i,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    pageOpened: '1.1 Открывается страница CAN-команды "AA-900397 cmd".',
    mainBlock:
      '1.2 В первом блоке отображаются поля "COMMAND NAME", "REPEAT RATE" и "DESCRIPTION" с данными выбранной команды.',
    commandLines:
      '1.3 Во втором блоке "COMMAND LINES" отображается список строк выбранной команды.',
  },
};
