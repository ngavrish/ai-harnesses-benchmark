import { createRunName } from './runData.js';

const CASE_ID = 'AA-900710-001';

/**
 * Данные кейса AA-900710-001: параметрическая мапа "Vehicle Speed Limits" чернового профиля
 * открывается в ECU Editor с параметрами и их значениями из конфигурации профиля.
 */
export const ECU_PROFILE_PARAMETER_MAP = {
  caseId: CASE_ID,
  title: 'Параметрическая мапа открывается с параметрами и их значениями из конфигурации профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный, и в нём
   * "Vehicle Speed Limits" = 85/110, поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID,
   * ECM+TCM, конфигурации по умолчанию, значения 81 и 112 из Test Data кейса).
   */
  copyName: createRunName('AA-900710 draft'),
  map: {
    name: 'Vehicle Speed Limits',
    catalogId: 246888,
    /** Параметры мапы и их значения из Test Data кейса. */
    parameters: [
      { name: 'Vehicle Speed Limit 1', value: '81' },
      { name: 'Vehicle Speed Limit 2', value: '112' },
    ],
  },
  api: {
    mapValue: '/api/ECUMapDataValue/',
  },
  testTimeoutMs: 600000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    parameterMap:
      '2.1 Параметрическая мапа открывается; отображаются её параметры и их значения из конфигурации профиля.',
  },
};
