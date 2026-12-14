import { createRunName } from './runData.js';

const CASE_ID = 'AA-900739-001';

/**
 * Данные кейса AA-900739-001: секция "Info" ECU Editor чернового профиля показывает Units, Min и Max
 * обычной мапы "Torque to Fuel Qty (EOM0)" и выбранного параметра параметрической мапы "Vehicle Speed Limits".
 */
export const ECU_MAP_INFO_UNITS = {
  caseId: CASE_ID,
  title:
    'Секция "Info" показывает Units, Min и Max мапы или выбранного параметра параметрической мапы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный, и в нём
   * "Vehicle Speed Limits" = 85/110 (параметра со значением 81 нет), поэтому черновик делается из
   * "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, значения 81 и 112 из Test Data кейса).
   */
  copyName: createRunName('AA-900739 draft'),
  /** Обычная мапа шага 1 (ECM MAPS → Injection Quantity → Main Injection). */
  regularMap: { name: 'Torque to Fuel Qty (EOM0)', catalogId: 247572 },
  /** Параметрическая мапа шага 3 (верхний уровень ECM MAPS) и её параметр со значением 81. */
  parameterMap: {
    name: 'Vehicle Speed Limits',
    catalogId: 246888,
    parameter: { name: 'Vehicle Speed Limit 1', value: '81' },
  },
  api: {
    mapValue: '/api/ECUMapDataValue/',
  },
  routes: {
    /** Маршрут ECU Editor профиля: /wp/ecueditor/<id>. */
    editor: '/wp/ecueditor/',
  },
  /** Локаторы ECU Editor (проверены вручную). */
  selectors: {
    /** Кнопка меню "View options" в заголовке мапы. */
    viewOptions: '.map-header-options .filter-options > a.filter-button',
    /** Флажок "Info" меню "View options" и его подпись (по подписи переключается флажок). */
    infoOption: '#infoOption',
    infoOptionLabel: 'label[for="infoOption"]',
    infoSection: '.map-body-info-container .info-panel',
    /** Подписи секции "Info": "Units: …", "Min: …", "Max: …"; у параметра первая подпись — его имя. */
    infoLabels: '#info .panel-info-label',
    selectedParameterName: '.parameter-table-row .parameter-name.selected',
  },
  /** Подписи пределов в секции "Info". */
  infoFields: ['Units', 'Min', 'Max'] as const,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    mapInfo: '2.1 В "Info" отображаются Units, Min и Max выбранной мапы.',
    parameterInfo: '4.1 В "Info" отображаются Units, Min и Max выбранного параметра.',
  },
};
