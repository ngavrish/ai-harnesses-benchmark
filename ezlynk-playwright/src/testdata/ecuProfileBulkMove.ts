import { createRunName } from './runData.js';

const CASE_ID = 'AA-900571-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900571-001: подтверждённое перемещение двух элементов в папку "AA-900571-target". */
export const ECU_PROFILE_BULK_MOVE = {
  caseId: CASE_ID,
  title: 'Подтверждённое перемещение переносит выбранные элементы в другую папку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Папка назначения того же Cal ID (Test Data) с меткой прогона. */
  get targetFolderName(): string {
    return createRunName('AA-900571-target');
  },
  /** Два собственных элемента для перемещения (Test Data) — папки с меткой прогона. */
  get itemNames(): string[] {
    return [1, 2].map((index) => createRunName(`AA-900571 item ${index}`));
  },
  moveTitle: /^\s*MOVE 2 ITEMS TO\s*$/i,
  selectedText: /^\s*2 items selected/i,
  moveButton: 'Move',
  selectedClass: /\bselected\b/,
  tickIcon: '.item-state img[src*="blue-tick"]',
  api: {
    move: '/api/calibrationIdentificationItems/move',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened: '2.1 Открывается модальное окно "MOVE 2 ITEMS TO".',
    targetTicked: '3.1 Папка "AA-900571-target" отмечена иконкой галочки.',
    modalClosed: '4.1 Модальное окно закрывается.',
    itemsGone: '4.2 Перемещённые элементы отсутствуют в текущей папке.',
    itemsInTarget: '5.1 Перемещённые элементы отображаются в папке "AA-900571-target".',
  },
};
