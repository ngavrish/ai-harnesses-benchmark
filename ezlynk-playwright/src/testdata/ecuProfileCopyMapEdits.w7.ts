import { ECU_PROFILE_MAP_EDITS } from './ecuProfileMapEdits.w7.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900760-001';

/**
 * Данные кейса AA-900760-001: копия профиля, созданная после правок мап "Vehicle Speed Limits" и
 * "Torque to Fuel Qty (EOM0)" в исходном draft-профиле, содержит эти изменения.
 */
export const ECU_PROFILE_COPY_MAP_EDITS = {
  caseId: CASE_ID,
  title:
    'Копия профиля, созданная после правок мап 1 и 2 в исходном профиле, содержит эти изменения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Профиль 1 — собственный draft-профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде
   * публичный, и его данные изменены прежними прогонами (85/110, строка 600 = 15), поэтому draft
   * делается из "AAT-REAL pub 5": тот же Cal ID, ECM+TCM, конфигурации по умолчанию, 81/112.
   */
  draftName: createRunName('AA-900760 draft'),
  /** Имя копии из шага 3 с меткой прогона. */
  profileCopyName: createRunName('AA-900760 profile1_copy'),
  speedLimits: ECU_PROFILE_MAP_EDITS.speedLimits,
  fuelQuantity: ECU_PROFILE_MAP_EDITS.fuelQuantity,
  copyOption: 'Copy',
  openInEditorOption: 'Open in Editor',
  copyModal: 'app-copy-ecu-profile-modal',
  createButton: 'Create',
  routes: {
    editor: '/wp/ecueditor/',
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
  },
  editorTimeoutMs: 120000,
  /** Draft создаётся через редактор, редактор открывается трижды, строки ищутся прокруткой. */
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    copyListed: '3.1 В списке "ECU Profiles" отображается профиль "AA-900760 profile1_copy".',
    editsCopied:
      '4.1 В профиле-копии "AA-900760 profile1_copy" сохранились все изменения, внесённые в мапу 1 ("Vehicle Speed Limits": 85 и 110) и мапу 2 ("Torque to Fuel Qty (EOM0)": строка 600 RPM, столбцы 11–74 = 15.0).',
  },
};
