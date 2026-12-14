import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900311-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Вкладка раздела "ECU Profiles", на которой лежит папка кейса. */
export type FolderTab = 'public' | 'draft';

/**
 * Добавляет к имени папки метку прогона, чтобы параллельные варианты не пересекались.
 * @param name Имя папки из кейса.
 * @returns Имя папки с меткой прогона.
 */
function formatVariantName(name: string): string {
  return `${name} ${readRunTag()}`;
}

/** Данные кейса AA-900311-001: опция "Delete" в меню 3dot public- и draft-папок. */
export const PROFILE_FOLDER_DELETE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция Delete доступна для public- и draft-папок',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Первая папка Cal ID в таблице вкладки "PUBLIC (N)" (сортировка по Cal ID). */
  calId: CAL_ID,
  /** Папки кейса по вкладкам в порядке шагов: сначала PUBLIC, затем DRAFT. */
  get folders(): [{ tab: FolderTab; name: string }, { tab: FolderTab; name: string }] {
    return [
      { tab: 'public', name: formatVariantName('AA-900311 public folder') },
      { tab: 'draft', name: formatVariantName('AA-900311 draft folder') },
    ];
  },
  deleteOption: 'Delete',
  /**
   * Возвращает путь страницы папки Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Путь страницы.
   */
  buildRoute(tab: FolderTab): string {
    return `/wp/ecuProfile/list/${tab}/${CAL_ID}`;
  },
  /**
   * Возвращает путь API списка папки Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Путь API.
   */
  buildListApi(tab: FolderTab): string {
    return `/api/ECUProfile/list/${tab}/${CAL_ID}`;
  },
  listTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
    deleteOption: '2.1 Опция "Delete" отображается для public- и draft-папок.',
  },
};
