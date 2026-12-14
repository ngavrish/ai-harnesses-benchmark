import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900393-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900393-001: единственную строку нельзя удалить при создании CAN-команды. */
export const ECU_PROFILE_CAN_SINGLE_LINE_NO_DELETE = {
  caseId: CASE_ID,
  title: 'Единственную строку нельзя удалить при создании CAN-команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900393 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900393 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса; команда не сохраняется. */
  commandName: 'AA-900393 cmd',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  /** Единственная строка шага "2. Add command". */
  lineNames: ['Line 1'],
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noLineDelete: '1.1 Кнопка с иконкой корзины рядом со строкой "Line 1" не появляется.',
  },
};
