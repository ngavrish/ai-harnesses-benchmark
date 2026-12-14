import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900740-001';

/**
 * Данные кейса AA-900740-001: в ECU Editor чернового профиля на мапе "Vehicle Speed Limits" закрытие
 * секции "Info" скрывает её, а её место занимает расширенная секция "Notes".
 */
export const ECU_INFO_CLOSE_NOTES = {
  caseId: CASE_ID,
  title: 'Закрытие "Info" скрывает секцию, её место занимает расширенная секция "Notes"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только чтение) и с
   * повреждёнными данными, поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID
   * F_SUPERDUTY_1112_67LCA, ECM+TCM).
   */
  copyName: createRunName('AA-900740 draft'),
  /** Мапа, открытая в Preconditions (верхний уровень ECM MAPS). */
  mapName: 'Vehicle Speed Limits',
  /** Локаторы секций справа от мапы (проверены вручную). */
  selectors: {
    infoSection: '.map-body-info-container .info-panel',
    notesSection: '.map-body-info-container .notes-panel',
    /** Значок закрытия в заголовке секции "Info". */
    infoCloseIcon: '.map-body-info-container .info-panel .map-panel-close-icon',
  },
  /** Допуск сравнения координат и высот секций, px. */
  layoutTolerancePx: 1,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    infoClosed: '1.1 Секция "Info" скрыта, её место занимает расширенная секция "Notes".',
  },
};
