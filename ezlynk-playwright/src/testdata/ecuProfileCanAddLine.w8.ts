import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900387-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900387-001: кнопка "+ Add line" добавляет следующую строку CAN-команды. */
export const ECU_PROFILE_CAN_ADD_LINE = {
  caseId: CASE_ID,
  title: 'Кнопка "+ Add line" добавляет следующую строку CAN-команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900387 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900387 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса; команда не сохраняется. */
  commandName: 'AA-900387 cmd',
  addLineButton: 'Add line',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  firstLineNumber: /^\s*Line 1\s*$/,
  secondLineNumber: /^\s*Line 2\s*$/,
  /** Названия строк после "+ Add line" по порядку сверху вниз. */
  lineNames: ['Line 1', 'Line 2'],
  /** Поля данных строки: maxlength полей Arb id и byte 1–8, число полей Comment. */
  lineFields: { valueMaxLengths: ['3', '2', '2', '2', '2', '2', '2', '2', '2'], commentFields: 1 },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    newLine: '1.1 Под строкой "Line 1" появляется новая строка "Line 2".',
    sameFields: '1.2 Новая строка содержит те же поля данных CAN-команды, что и "Line 1".',
  },
};
