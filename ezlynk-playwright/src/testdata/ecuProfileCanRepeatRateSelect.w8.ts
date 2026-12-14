import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900394-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900394-001: шаг "3. Select repeat rate" выбирает временной интервал CAN-команды. */
export const ECU_PROFILE_CAN_REPEAT_RATE_SELECT = {
  caseId: CASE_ID,
  title: 'Шаг "3. Select repeat rate" выбирает временной интервал CAN-команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900394 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900394 CAN r${runLabel.repeat}`);
  },
  /** Имя и описание команды из кейса; команда не сохраняется. */
  commandName: 'AA-900394 cmd',
  commandDescription: 'AA-900394 description',
  /** Значения строки "Line 1" из Preconditions. */
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  step3Title: /^\s*3\. Select repeat rate\s*$/i,
  /** Интервал по умолчанию. */
  noneRate: 'None',
  /** Минимальное число плашек: "None" и как минимум один другой интервал. */
  minRateCount: 2,
  rateBlockSelector: 'app-repeat-rate .repeat-rate-block',
  rateValueSelector: '.repeat-rate-value',
  checkmarkSelector: 'img.checkmark-on-list',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    step3: '1.1 Открывается шаг "3. Select repeat rate" со списком плашек временных интервалов.',
    noneDefault:
      '1.2 Интервал "None" выбран по умолчанию, и в его плашке отображается иконка галочки.',
    selectedChecked: '2.1 В плашке выбранного интервала появляется иконка галочки.',
    noneUnchecked: '2.2 В плашке "None" иконка галочки больше не отображается.',
  },
};
