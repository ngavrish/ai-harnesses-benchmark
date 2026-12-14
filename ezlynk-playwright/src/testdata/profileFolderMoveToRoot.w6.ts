import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900547-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
/** Номер повтора теста (repeat-each): повторы в одном воркере получают разные имена папок. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя папки кейса с номером повтора и меткой прогона.
 * @param name Имя папки из кейса, например "AA-900547 parent".
 * @returns Имя вида "AA-900547 parent r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/** Данные кейса AA-900547-001: "Move" в корневую папку Cal ID переносит папку из вложенной папки. */
export const PROFILE_FOLDER_MOVE_TO_ROOT = {
  caseId: CASE_ID,
  title: '"Move" в корневую папку Cal ID переносит элемент из вложенной папки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя родительской папки "AA-900547 parent" с меткой прогона (корень Cal ID). */
  get parentFolderName(): string {
    return formatCaseName('AA-900547 parent');
  },
  /** Имя перемещаемой папки "AA-900547 moved" с меткой прогона (внутри parent до шага 5). */
  get movedFolderName(): string {
    return formatCaseName('AA-900547 moved');
  },
  moveOption: 'Move',
  moveModalTitle: /^\s*MOVE 1 ITEM TO\s*$/,
  moveButtonText: /^\s*Move\s*$/,
  api: {
    move: '/api/calibrationIdentificationItems/move',
  },
  /** Путь подпапки в адресе страницы; группа 1 — id папки. */
  folderUrl: /\/folder\/(\d+)(\?|$)/,
  /** Тайм-аут теста: на медленном стенде подготовка и Cleanup идут по несколько минут. */
  testTimeoutMs: 900_000,
  /** Сколько ждать отрисовки строки своей папки при прокрутке таблицы (порции на медленном стенде). */
  revealTimeoutMs: 240_000,
  /** Сколько ждать скрытия общего индикатора загрузки страницы. */
  loadingTimeoutMs: 300_000,
  /** Шаг прокрутки таблицы колесом мыши. */
  wheelStepPx: 2_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    parentTable: '1.1 Открывается таблица папки "AA-900547 parent" с элементом "AA-900547 moved".',
    menu: '2.1 Открывается дропдаун с опцией "Move".',
    modal: '3.1 Открывается модальное окно "MOVE 1 ITEM TO" со списком папок назначения.',
    rootSelected: '4.1 Корневая папка Cal ID отмечена иконкой галочки.',
    closed: '5.1 Модальное окно закрывается.',
    goneFromParent: '5.2 "AA-900547 moved" отсутствует в таблице папки "AA-900547 parent".',
    inRoot: '6.1 "AA-900547 moved" отображается в таблице корневой папки Cal ID.',
  },
};
