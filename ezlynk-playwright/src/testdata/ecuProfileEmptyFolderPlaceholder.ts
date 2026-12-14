import { ECU_PROFILE_EMPTY_CAL_ID } from './ecuProfileEmptyCalId.js';
import { createRunName } from './runData.js';
import type { BreadcrumbsTab } from './profileFolderBreadcrumbs.js';

const CASE_ID = 'AA-900314-001';

/** Имена папок кейса с меткой прогона; одна метка на процесс воркера, поэтому имена стабильны внутри теста. */
const FOLDERS: Record<BreadcrumbsTab, string> = {
  public: createRunName('AA-900314 public folder'),
  draft: createRunName('AA-900314 draft folder'),
};

/** Данные кейса AA-900314-001: плейсхолдер пустой вложенной папки на вкладках PUBLIC и DRAFT. */
export const ECU_PROFILE_EMPTY_FOLDER_PLACEHOLDER = {
  caseId: CASE_ID,
  title: 'Пустая вложенная папка показывает плейсхолдер public- или draft-вкладки',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Папки кейса по вкладкам. */
  folders: FOLDERS,
  /** Текст плейсхолдера вкладки — дословно из Expected results кейса. */
  placeholderText: ECU_PROFILE_EMPTY_CAL_ID.placeholderText,
  /** Шаг прокрутки таблицы колесом мыши и ожидание подгрузки порции. */
  wheelStepPx: 600,
  scrollWaitMs: 5000,
  loadTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicPlaceholder:
      '1.1 Отображается public-плейсхолдер "Public ECU Profiles allow you to assign them to vehicles and share with other technicians. They could be the profiles shared with you by other technicians or your own profiles, created using the \\"Upload ECU Profile\\" and published.".',
    draftPlaceholder:
      '2.1 Отображается draft-плейсхолдер "You can create draft profiles, which are ECU Profiles, editable in ECU Editor tool, provided by EZ LYNK. Once finished editing draft profile, you can publish it in order to install on vehicles or share it with other technicians. You need to have your own binaries to create such profiles.".',
  },
};
