import { createRunName } from './runData.js';
const CASE_ID = 'AA-900560-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (repeat-each); задаёт фикстура перед подготовкой, входит в имена данных. */
const runLabel = { repeat: 0 };

/**
 * Формирует имя сущности кейса с номером повтора и меткой прогона.
 * @param name Имя из кейса, например "AA-900560 sibling".
 * @returns Имя вида "AA-900560 sibling r0 <метка прогона>".
 */
function formatCaseName(name: string): string {
  return createRunName(`${name} r${runLabel.repeat}`);
}

/** Данные кейса AA-900560-001: удаление папки из списка элементов родительской папки. */
export const PROFILE_NESTED_FOLDER_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление папки из списка элементов родительской папки удаляет только эту папку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Общий префикс имён папки parent в корне Cal ID (для Cleanup вместе с isRunName). */
  parentPrefix: 'AA-900560 parent r',
  /** Одноразовая папка "AA-900560 parent" в корне Cal ID. */
  get parentFolderName(): string {
    return formatCaseName('AA-900560 parent');
  },
  /** Удаляемая папка "AA-900560" внутри parent. */
  get folderName(): string {
    return formatCaseName('AA-900560');
  },
  /** Соседняя папка "AA-900560 sibling" внутри parent. */
  get siblingFolderName(): string {
    return formatCaseName('AA-900560 sibling');
  },
  deleteOption: 'Delete',
  deleteButtonText: 'Delete',
  /** Текст предупреждения об удалении в теле окна. */
  warningConfirmText: /Please confirm deleting 1 item\./,
  routes: {
    /**
     * Строит маршрут подпапки Cal ID на вкладке PUBLIC.
     * @param id Id папки.
     * @returns Маршрут папки.
     */
    buildFolder: (id: number): string => `/wp/ecuProfile/list/public/${CAL_ID}/folder/${id}`,
    /**
     * Строит шаблон URL страницы подпапки.
     * @param id Id папки.
     * @returns Регулярное выражение URL папки.
     */
    buildFolderUrl: (id: number): RegExp => new RegExp(`/public/${CAL_ID}/folder/${id}(\\?|$)`),
  },
  api: {
    deleteItems: '/api/ecuProfileItems/delete',
  },
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    warning: '2.1 Открывается модальное окно с предупреждением об удалении и кнопкой "Delete".',
    closed: '3.1 Модальное окно закрывается; остаётся открытой страница папки "AA-900560 parent".',
    deleted:
      '3.2 Папка "AA-900560" отсутствует в списке элементов папки "AA-900560 parent"; папка "AA-900560 sibling" по-прежнему отображается в списке.',
  },
};
