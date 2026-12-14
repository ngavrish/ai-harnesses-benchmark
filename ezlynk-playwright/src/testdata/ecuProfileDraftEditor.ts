import { createRunName } from './runData.js';

const CASE_ID = 'AA-900677-001';

/**
 * Данные кейса AA-900677-001: собственный draft-профиль открывается в ECU Editor в режиме
 * редактирования, значение параметра мапы "Vehicle Speed Limits" меняется с 81 на 85.
 */
export const ECU_PROFILE_DRAFT_EDITOR = {
  caseId: CASE_ID,
  title: 'Draft-профиль открывается в ECU Editor в режиме редактирования',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Публичный источник копии (общие данные стенда: только чтение). У "AAT-REAL ECMTCM 1" на стенде
   * в "Vehicle Speed Limits" уже 85/110; "AAT-REAL pub 5" — тот же Cal ID, ECM+TCM, конфигурации
   * по умолчанию и значения 81/112 из Test Data кейса.
   */
  sourceProfileName: 'AAT-REAL pub 5',
  /** Имя draft-профиля из кейса с меткой прогона: копии параллельных прогонов не пересекаются. */
  copyName: createRunName('AA-900677 draft'),
  map: {
    name: 'Vehicle Speed Limits',
    catalogId: 246888,
    /** Параметр со значением 81. */
    parameter: 'Vehicle Speed Limit 1',
    initialValue: '81',
    newValue: '85',
  },
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    editor: '/wp/ecueditor/',
  },
  api: {
    mapValue: '/api/ECUMapDataValue/',
  },
  apiTimeoutMs: 120000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editMode: '1.1 Профиль открыт в режиме редактирования.',
    editing: '2.1 Редактирование значений доступно.',
  },
};
