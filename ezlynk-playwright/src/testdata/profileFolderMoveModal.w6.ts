import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900546-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900546-001: "Move" в меню 3dot папки открывает окно "MOVE 1 ITEM TO". */
export const PROFILE_FOLDER_MOVE_MODAL = {
  caseId: CASE_ID,
  title: '"Move" открывает окно перемещения со списком папок назначения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общий префикс имён папок кейса (для Cleanup вместе с isRunName). */
  folderPrefix: 'AA-900546 ',
  /** Имя перемещаемой папки "AA-900546 source" с меткой прогона. */
  get sourceFolderName(): string {
    return createRunName('AA-900546 source');
  },
  /** Имя папки назначения "AA-900546 target" с меткой прогона. */
  get targetFolderName(): string {
    return createRunName('AA-900546 target');
  },
  moveOption: 'Move',
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  cancelButtonText: /^\s*Cancel\s*$/,
  api: {
    hierarchy: '/api/ecuProfileItems/hierarchy',
  },
  /** Сдвиг колеса мыши при поиске своей строки в догружаемой таблице корня. */
  wheelStepPx: 1500,
  revealTimeoutMs: 60_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Move".',
    modal: '2.1 Открывается модальное окно "MOVE 1 ITEM TO".',
    targets:
      '2.2 В списке отображаются папки, в которые можно переместить "AA-900546 source", включая "AA-900546 target".',
  },
};
