import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900390-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900390-001: переполнение списка строк CAN-команды показывает вертикальный скролл. */
export const ECU_PROFILE_CAN_LINES_SCROLL = {
  caseId: CASE_ID,
  title: 'Переполнение списка строк CAN-команды показывает вертикальный скролл',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900390 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900390 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса; команда не сохраняется. */
  commandName: 'AA-900390 cmd',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  /** Предел строк пробного визарда: на стенде скролл появляется на 5-й строке при окне 1280×720. */
  maxProbeLines: 30,
  /** Значения overflow-y, при которых у области строк есть вертикальный скролл. */
  scrollOverflowValues: ['auto', 'scroll'],
  /** Прокрутка колесом мыши над областью строк, px. */
  wheelDeltaY: 200,
  /**
   * Название строки по номеру.
   * @param index Номер строки (с 1).
   * @returns Название "Line <номер>".
   */
  formatLineName(index: number): string {
    return `Line ${index}`;
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    newLine: '1.1 Под последней строкой добавляется строка "Line N + 1".',
    scroll: '1.2 В области строк визарда появляется вертикальный скролл.',
  },
};
