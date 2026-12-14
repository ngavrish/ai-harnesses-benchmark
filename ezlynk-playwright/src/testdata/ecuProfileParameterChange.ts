import { createRunName } from './runData.js';

const CASE_ID = 'AA-900711-001';

/**
 * Данные кейса AA-900711-001: в черновом профиле в ECU Editor значения параметров параметрической
 * мапы "Vehicle Speed Limits" меняются с 81 и 112 на 85 и 110.
 */
export const ECU_PROFILE_PARAMETER_CHANGE = {
  caseId: CASE_ID,
  title: 'Изменение параметров параметрической мапы меняет значения параметров',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный и в нём
   * "Vehicle Speed Limits" уже 85/110, поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID,
   * ECM+TCM, значения 81 и 112 из Test Data кейса).
   */
  copyName: createRunName('AA-900711 draft'),
  map: {
    name: 'Vehicle Speed Limits',
    /** Параметры мапы: исходные и новые значения из Test Data кейса. */
    parameters: [
      { name: 'Vehicle Speed Limit 1', initialValue: '81', newValue: '85' },
      { name: 'Vehicle Speed Limit 2', initialValue: '112', newValue: '110' },
    ],
  },
  api: {
    mapValue: '/api/ECUMapDataValue/',
  },
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editMode: '1.1 Профиль открыт в режиме редактирования.',
    parameterMap:
      '2.1 Открывается параметрическая мапа "Vehicle Speed Limits" со значениями параметров 81 и 112.',
    changedValues: '3.1 Параметры мапы имеют значения 85 и 110.',
  },
};
