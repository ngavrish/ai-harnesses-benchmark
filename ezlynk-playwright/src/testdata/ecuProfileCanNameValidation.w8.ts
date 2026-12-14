import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900385-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900385-001: поле "NAME" требует значение и принимает имя длиной 100 символов. */
export const ECU_PROFILE_CAN_NAME_VALIDATION = {
  caseId: CASE_ID,
  title: 'Поле "NAME" требует значение и принимает имя длиной 100 символов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной draft-копии "AA-900385 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900385 CAN r${runLabel.repeat}`);
  },
  /** Имя команды из кейса (100 символов); команда не сохраняется. */
  commandName:
    'AA-900385 cmd AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  commandNameLength: 100,
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  tooltipText: /^\s*Enter command name\s*$/,
  lineNumber: /^\s*Line 1\s*$/,
  emptyValue: /^$/,
  nextButton: 'Next',
  /** Задержка app-button стенда (300 мс) с запасом: более ранний повторный клик игнорируется. */
  buttonClickDelayMs: 500,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    icon: '1.1 В поле "NAME" появляется круглая иконка (!), а шаг визарда не меняется.',
    tooltip: '2.1 Отображается тултип "Enter command name".',
    step2: '4.1 Открывается шаг "2. Add command" с одной строкой "Line 1".',
    description: '4.2 Пустое опциональное поле "DESCRIPTION" не препятствует переходу.',
  },
};
