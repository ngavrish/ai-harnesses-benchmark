import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900392-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900392-001: удаление строки доступно для каждой из нескольких строк CAN-команды. */
export const ECU_PROFILE_CAN_LINE_DELETE_HOVER = {
  caseId: CASE_ID,
  title: 'Удаление строки доступно для каждой из нескольких строк',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900392 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900392 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса; команда не сохраняется. */
  commandName: 'AA-900392 cmd',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  /** Названия строк после "+ Add line" по порядку сверху вниз. */
  lineNames: ['Line 1', 'Line 2'],
  /** Кнопка удаления строки — иконка корзины в ячейке удаления строки. */
  deleteIconSelector: '.line-delete-cell img.delete-icon',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    firstLineDelete: '1.1 Рядом со строкой "Line 1" появляется кнопка с иконкой корзины.',
    secondLineDelete: '2.1 Рядом со строкой "Line 2" появляется кнопка с иконкой корзины.',
  },
};
