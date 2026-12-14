import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900381-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900381-001: меню строки CAN-команды открывает окно "Confirm removal". */
export const ECU_PROFILE_CAN_REMOVE_MENU = {
  caseId: CASE_ID,
  title: 'Меню строки CAN-команды открывает модальное окно "Confirm removal"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной draft-копии "AA-900381 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900381 CAN r${runLabel.repeat}`);
  },
  /** CAN-команда кейса с пустым описанием. */
  command: { name: 'AA-900381 cmd', description: '' },
  /** Попыток копирования, если шлюз оборвал запрос и копия не появилась в DRAFT. */
  copyAttempts: 3,
  /** Начало сообщения findOwnCopyInDraft, когда копии прогона нет в DRAFT. */
  copyMissingPrefix: 'Нет копии ',
  caseCanTabText: /^\s*can commands \(1\)\s*$/i,
  removeOption: 'Remove CAN command',
  confirmTitle: /^\s*Confirm removal\s*$/,
  deleteButton: 'Delete',
  cancelButton: 'Cancel',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    threeDot: '1.1 В строке команды появляется кнопка с иконкой 3dot.',
    dropdown: '2.1 Открывается дропдаун с опцией "Remove CAN command".',
    confirm: '3.1 Открывается модальное окно "Confirm removal" с кнопкой "Delete".',
  },
};
