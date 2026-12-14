import type { FolderOptionCaseData, FolderTab } from './ecuProfileFolderMoveOption.js';
import { createRunName } from './runData.js';
const CASE_ID = 'AA-900310-001';

/** Данные кейса AA-900310-001: "Rename" в меню 3dot у public- и draft-папки. */
export const ECU_PROFILE_FOLDER_RENAME_OPTION = {
  caseId: CASE_ID,
  title: 'Опция "Rename" доступна для public- и draft-папок',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имена папок кейса по вкладкам (с меткой прогона). */
  folderNames: {
    public: createRunName('AA-900310 public folder'),
    draft: createRunName('AA-900310 draft folder'),
  } as Record<FolderTab, string>,
  menuOption: 'Rename',
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
    menuOption: '2.1 Опция "Rename" отображается для public- и draft-папок.',
  },
} satisfies FolderOptionCaseData & Record<string, unknown>;
