import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900548-001';

/** Данные кейса AA-900548-001: "Move" в некорневую папку переносит элемент в выбранную папку. */
export const PROFILE_FOLDER_MOVE_TO_SUBFOLDER = {
  caseId: CASE_ID,
  title: '"Move" в некорневую папку переносит элемент в выбранную папку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя исходной папки "AA-900548 source" с меткой прогона (корень Cal ID). */
  get sourceFolderName(): string {
    return createRunName('AA-900548 source');
  },
  /** Имя папки назначения "AA-900548 target" с меткой прогона (корень Cal ID). */
  get targetFolderName(): string {
    return createRunName('AA-900548 target');
  },
  /** Имя перемещаемой папки "AA-900548 moved" с меткой прогона (в source до шага 5). */
  get movedFolderName(): string {
    return createRunName('AA-900548 moved');
  },
  moveOption: 'Move',
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  /** Путь подпапки в адресе страницы. */
  folderUrl: /\/folder\/\d+(\?|$)/,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sourceTable: '1.1 Открывается таблица папки "AA-900548 source" с элементом "AA-900548 moved".',
    menu: '2.1 Открывается дропдаун с опцией "Move".',
    modal: '3.1 Открывается модальное окно "MOVE 1 ITEM TO" со списком папок назначения.',
    targetSelected: '4.1 Папка "AA-900548 target" отмечена иконкой галочки.',
    closed: '5.1 Модальное окно закрывается.',
    goneFromSource: '5.2 "AA-900548 moved" отсутствует в таблице папки "AA-900548 source".',
    inTarget: '6.1 "AA-900548 moved" отображается в таблице папки "AA-900548 target".',
  },
};
