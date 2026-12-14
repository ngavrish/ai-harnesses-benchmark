import { createRunName } from './runData.js';

const CASE_ID = 'AA-900574-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900574-001: перетаскивание одного и нескольких выбранных элементов в папку "AA-900574-target". */
export const ECU_PROFILE_DRAG_MOVE = {
  caseId: CASE_ID,
  title: 'Перетаскивание переносит один и несколько выбранных элементов в папку назначения',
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
    return createRunName('AA-900574-target');
  },
  /** Три собственных элемента для перемещения (Test Data) — папки с меткой прогона. */
  get itemNames(): string[] {
    return [this.singleItemName, ...this.selectedItemNames];
  },
  /** Элемент, который перетаскивается один на шаге 1. */
  get singleItemName(): string {
    return createRunName('AA-900574 item 1');
  },
  /** Два оставшихся элемента, отмечаемые чекбоксами на шаге 2. */
  get selectedItemNames(): string[] {
    return [this.draggedSelectedName, createRunName('AA-900574 item 3')];
  },
  /** Выбранный элемент, за который перетаскивается выделение на шаге 3. */
  get draggedSelectedName(): string {
    return createRunName('AA-900574 item 2');
  },
  selectedText: /^\s*2 items selected/i,
  restoreSelectedText: /^\s*3 items selected/i,
  restoreTitle: /^\s*MOVE 3 ITEMS TO\s*$/i,
  /** Сдвиг указателя после нажатия, чтобы перетаскивание началось (порог CDK — 5 px). */
  dragStartOffsetPx: 15,
  dragSteps: 20,
  api: {
    move: '/api/calibrationIdentificationItems/move',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singleGone: '1.1 Перетащенный элемент отсутствует в текущей папке.',
    selectedGone: '3.1 Оба выбранных элемента отсутствуют в текущей папке.',
    allInTarget: '4.1 В папке "AA-900574-target" отображаются все три перемещённых элемента.',
  },
};
