import { createRunName } from './runData.js';

const CASE_ID = 'AA-900569-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900569-001: окно "MOVE 1 ITEM TO" / "MOVE X ITEMS TO" для одного и трёх элементов. */
export const ECU_PROFILE_BULK_MOVE_MODAL = {
  caseId: CASE_ID,
  title:
    'Модальное окно "MOVE 1 ITEM TO" / "MOVE X ITEMS TO" открывается для одного и нескольких выбранных элементов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Папка того же Cal ID, доступная как место назначения (Test Data). */
  get targetFolderName(): string {
    return createRunName('AA-900569 target');
  },
  /** Три собственные папки — тестовые элементы (Test Data): первая выбирается на шаге 1, две другие — на шаге 4. */
  get itemNames(): string[] {
    return [1, 2, 3].map((index) => createRunName(`AA-900569 item ${index}`));
  },
  singleTitle: /^\s*MOVE 1 ITEM TO\s*$/i,
  multipleTitle: /^\s*MOVE 3 ITEMS TO\s*$/i,
  singleSelected: /^\s*1 item selected/i,
  multipleSelected: /^\s*3 items selected/i,
  cancelButton: 'Cancel',
  checkedIconClass: /\bchecked\b/,
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    hierarchy: '/api/ecuProfileItems/hierarchy',
  },
  wheelStepPx: 600,
  scrollWaitMs: 5000,
  loadTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singleOpened: '2.1 Открывается модальное окно "MOVE 1 ITEM TO".',
    singleFolders: '2.2 В модальном окне отображаются папки, в которые можно переместить элемент.',
    multipleOpened:
      '5.1 Открывается модальное окно "MOVE X ITEMS TO", где X — количество выбранных элементов (3).',
    multipleFolders:
      '5.2 В модальном окне отображаются папки, в которые можно переместить элементы.',
  },
};
