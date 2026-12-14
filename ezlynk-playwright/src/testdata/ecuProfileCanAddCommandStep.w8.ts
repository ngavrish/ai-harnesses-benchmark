import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900384-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900384-001: "+ Add command" открывает первый шаг визарда создания CAN-команды. */
export const ECU_PROFILE_CAN_ADD_COMMAND_STEP = {
  caseId: CASE_ID,
  title: 'Кнопка "+ Add command" открывает первый шаг создания CAN-команды',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной draft-копии "AA-900384 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900384 CAN r${runLabel.repeat}`);
  },
  startCanTabText: /^\s*can commands \(0\)\s*$/i,
  stepTitle: /^\s*1\. Add command\s*$/i,
  nameTitle: /^\s*name\s*$/i,
  descriptionTitle: /^\s*description\s*$/i,
  nextButton: 'Next',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    step: '1.1 Открывается визард на шаге "1. Add command".',
    name: '1.2 На шаге отображается обязательное поле "NAME".',
    description: '1.2 На шаге отображается опциональное поле "DESCRIPTION".',
    next: '1.2 На шаге отображаются обязательное поле "NAME", опциональное поле "DESCRIPTION" и кнопка "Next".',
  },
};
