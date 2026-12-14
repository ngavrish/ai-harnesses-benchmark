import type { FolderOptionCaseData, FolderTab } from './ecuProfileFolderMoveOption.js';
import { createRunName } from './runData.js';
const CASE_ID = 'AA-900315-001';

/** Данные кейса AA-900315-001: меню 3dot в заголовке страницы public- и draft-папки. */
export const ECU_PROFILE_FOLDER_HEADER_MENU = {
  caseId: CASE_ID,
  title: 'Меню 3dot в заголовке папки показывает действия для её вкладки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имена папок кейса по вкладкам (с меткой прогона). */
  folderNames: {
    public: createRunName('AA-900315 public folder'),
    draft: createRunName('AA-900315 draft folder'),
  } as Record<FolderTab, string>,
  menuOption: 'Share with technician',
  /** Пункты меню 3dot заголовка public-папки (2.1). */
  publicOptions: ['Share with technician', 'Move', 'Rename', 'Delete'],
  /** Пункты меню 3dot заголовка draft-папки (4.1). */
  draftOptions: ['Move', 'Rename', 'Delete'],
  /** Пункт, которого нет в меню draft-папки (4.2). */
  shareOption: 'Share with technician',
  /** Последний пункт меню: его видимость означает, что меню отрисовано полностью. */
  lastMenuOption: 'Delete',
  sidebarRoute: '/wp/ecuProfile/list/public',
  draftTabRoute: '/wp/ecuProfile/list/draft',
  draftTabListApi: '/api/ECUProfile/list/draft',
  listTimeoutMs: 90000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menuButton: 'Рядом с названием страницы папки отображается кнопка с иконкой 3dot.',
    menuOption: '2.1 Дропдаун содержит "Share with technician", "Move", "Rename" и "Delete".',
    publicMenu: '2.1 Дропдаун содержит "Share with technician", "Move", "Rename" и "Delete".',
    draftMenu: '4.1 Дропдаун содержит "Move", "Rename" и "Delete".',
    draftNoShare: '4.2 Опция "Share with technician" не отображается.',
  },
};

/** Часть данных кейса, общая с кейсами "опция X в меню 3dot папки" (создание и удаление папок). */
export const FOLDER_HEADER_MENU_CASE_DATA: FolderOptionCaseData = ECU_PROFILE_FOLDER_HEADER_MENU;
