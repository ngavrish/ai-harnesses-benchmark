import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900312-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Вкладка списка Cal ID раздела "ECU Profiles". */
export type FolderTab = 'public' | 'draft';

/**
 * Добавляет к имени папки метку прогона, чтобы параллельные варианты не пересекались.
 * @param name Имя папки из кейса.
 * @returns Имя папки с меткой прогона.
 */
function formatVariantName(name: string): string {
  return `${name} ${readRunTag()}`;
}

/** Данные кейса AA-900312-001: "Share with technician" в меню 3dot только у public-папки. */
export const ECU_PROFILE_FOLDER_SHARE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Share with technician" доступна только public-папке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имена папок кейса по вкладкам (с меткой прогона). */
  get folderNames(): Record<FolderTab, string> {
    return {
      public: formatVariantName('AA-900312 public folder'),
      draft: formatVariantName('AA-900312 draft folder'),
    };
  },
  tabs: ['public', 'draft'] as FolderTab[],
  shareOption: 'Share with technician',
  /** Последний пункт меню 3dot папки: его видимость означает, что меню отрисовано полностью. */
  lastMenuOption: 'Delete',
  /**
   * Формирует маршрут списка Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Путь страницы.
   */
  formatRoute(tab: FolderTab): string {
    return `/wp/ecuProfile/list/${tab}/${CAL_ID}`;
  },
  /**
   * Формирует путь API списка Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Путь API.
   */
  formatListApi(tab: FolderTab): string {
    return `/api/ECUProfile/list/${tab}/${CAL_ID}`;
  },
  api: {
    createFolder: '/api/ecuProfileFolder',
  },
  listTimeoutMs: 90000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
    shareOption:
      '2.1 Опция "Share with technician" отображается для public-папки и отсутствует для draft-папки.',
  },
};
