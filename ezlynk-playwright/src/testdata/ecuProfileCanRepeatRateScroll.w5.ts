import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900395-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/**
 * Данные кейса AA-900395-001: вертикальный скролл списка шага "3. Select repeat rate" открывает скрытые
 * плашки интервалов в исходном порядке без пропусков и дубликатов.
 */
export const ECU_PROFILE_CAN_REPEAT_RATE_SCROLL = {
  caseId: CASE_ID,
  title: 'Вертикальный скролл открывает скрытые интервалы repeat rate',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900395 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900395 CAN r${runLabel.repeat}`);
  },
  commandName: 'AA-900395 cmd',
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  startCanTabText: /^\s*can commands \(0\)\s*$/i,
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  step3Title: /^\s*3\. Select repeat rate\s*$/i,
  nextButton: 'Next',
  /** Задержка app-button между кликами (clickDelay в бандле стенда). */
  buttonClickDelayMs: 300,
  rateListSelector: 'cdk-virtual-scroll-viewport.scrollbar-repeat-rate',
  rateBlockSelector: '.repeat-rate-block',
  rateValueSelector: '.repeat-rate-value',
  /** Значения overflow-y, при которых область прокручивается по вертикали. */
  scrollableOverflow: /^(auto|scroll)$/,
  /** Шаг колеса мыши над областью списка, px. */
  wheelStepPx: 200,
  /** Предел числа прокруток до конца списка. */
  maxWheelSteps: 10,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    step3: '1.1 Открывается шаг "3. Select repeat rate".',
    scrollbar: '1.2 В области списка временных интервалов отображается вертикальный скролл.',
    revealed:
      '2.1 Отображаются плашки интервалов, которые до прокрутки находились за пределами видимой области.',
    order: '2.2 Плашки сохраняют исходный порядок без пропусков и дубликатов.',
  },
};
