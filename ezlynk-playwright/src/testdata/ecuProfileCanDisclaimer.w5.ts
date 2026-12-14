import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900373-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900373-001: первое открытие CAN-команд показывает модальное окно "Disclaimer". */
export const ECU_PROFILE_CAN_DISCLAIMER = {
  caseId: CASE_ID,
  title: 'Первое открытие CAN-команд показывает модальное окно "Disclaimer"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900373 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900373 CAN r${runLabel.repeat}`);
  },
  command: { name: 'AA-900373 cmd', description: '' },
  canTabText: /^\s*can commands \(1\)\s*$/i,
  disclaimerTitle: /^\s*Disclaimer\s*$/,
  dontShowText: /^\s*Don't show this again\s*$/,
  cancelButton: 'Cancel',
  acceptButton: 'Accept',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    opened: '1.1 Открывается модальное окно "Disclaimer".',
    controls:
      '1.2 В модальном окне отображаются выключенный чекбокс "Don\'t show this again" и кнопки "Cancel" и "Accept".',
    tabNotOpened: '1.3 Вкладка "CAN COMMANDS (1)" не открывается.',
  },
};
