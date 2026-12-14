import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900382-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900382-001: подтверждённое удаление убирает выбранную CAN-команду из таблицы. */
export const ECU_PROFILE_CAN_COMMAND_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление из таблицы убирает выбранную CAN-команду',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной draft-копии "AA-900382 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900382 CAN r${runLabel.repeat}`);
  },
  /** Удаляемая CAN-команда кейса. */
  removedCommand: { name: 'AA-900382 cmd 1', description: 'AA-900382 description' },
  /** CAN-команда, которая остаётся в таблице. */
  keptCommand: { name: 'AA-900382 cmd 2', description: '' },
  startCanTabText: /^\s*can commands \(2\)\s*$/i,
  resultCanTabText: /^\s*can commands \(1\)\s*$/i,
  /** Сколько раз пробовать копирование, если POST копии потерялся и копия не появилась. */
  copyAttempts: 3,
  /** Начало текста ошибки copySourceAs, когда копия не создана. */
  copyMissingPrefix: 'Нет копии ',
  removeOption: 'Remove CAN command',
  confirmTitle: /^\s*Confirm removal\s*$/,
  deleteButton: 'Delete',
  cancelButton: 'Cancel',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirm: '3.1 Открывается модальное окно "Confirm removal".',
    closed: '4.1 Модальное окно закрывается.',
    removedAbsent: '4.2 Строка "AA-900382 cmd 1" отсутствует в таблице.',
    keptPresent: '4.2 Строка "AA-900382 cmd 2" остаётся в таблице.',
    counter: '4.3 Название вкладки изменяется на "CAN COMMANDS (1)".',
  },
};
