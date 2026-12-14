import { createRunName } from './runData.js';
const CASE_ID = 'AA-900309-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Вкладка списка Cal ID раздела "ECU Profiles". */
export type FolderTab = 'public' | 'draft';

/** Данные кейса "опция X в меню 3dot у public- и draft-папки", которые различаются между кейсами. */
export type FolderOptionCaseData = {
  /** Имена папок кейса по вкладкам (с меткой прогона). */
  folderNames: Record<FolderTab, string>;
  /** Проверяемая опция меню 3dot. */
  menuOption: string;
  /** Пункты Expected results: 1.1 — кнопка 3dot, 2.1 — опция меню. */
  expected: { menuButton: string; menuOption: string };
};

/** Данные кейса AA-900309-001: "Move" в меню 3dot у public- и draft-папки. */
export const ECU_PROFILE_FOLDER_MOVE_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Move" доступна для public- и draft-папок',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имена папок кейса по вкладкам (с меткой прогона). */
  folderNames: {
    public: createRunName('AA-900309 public folder'),
    draft: createRunName('AA-900309 draft folder'),
  } as Record<FolderTab, string>,
  tabs: ['public', 'draft'] as FolderTab[],
  menuOption: 'Move',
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
    menuOption: '2.1 Опция "Move" отображается для public- и draft-папок.',
  },
};
