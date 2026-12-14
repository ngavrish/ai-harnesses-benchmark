import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900759-001';

/**
 * Данные кейса AA-900759-001: изменения мап "Vehicle Speed Limits" и "Torque to Fuel Qty (EOM0)"
 * собственного draft-профиля сохраняются после "Exit" и повторного открытия в ECU Editor.
 */
export const ECU_PROFILE_MAP_EDITS = {
  caseId: CASE_ID,
  title: 'Изменения двух мап сохраняются в обычном профиле после повторного открытия',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Собственный draft-профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный
   * (только для чтения), и его данные изменены прежними прогонами (85/110, строка 600 = 15).
   * Поэтому draft делается из "AAT-REAL pub 5": тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM,
   * конфигурации по умолчанию, значения 81/112 из Test Data кейса.
   */
  copyName: createRunName('AA-900759 draft'),
  /** Мапа 1: параметры и правки из Test Data кейса. */
  speedLimits: {
    name: 'Vehicle Speed Limits',
    parameters: [
      { name: 'Vehicle Speed Limit 1', initialValue: '81', newValue: '85' },
      { name: 'Vehicle Speed Limit 2', initialValue: '112', newValue: '110' },
    ],
  },
  /** Мапа 2: строка 600 RPM (ось Y, индекс 1), столбцы 11–74 (ось X, индексы 1..3). */
  fuelQuantity: {
    name: 'Torque to Fuel Qty (EOM0)',
    row: { y: 1, label: '600' },
    columns: [
      { x: 1, label: '11' },
      { x: 2, label: '37' },
      { x: 3, label: '74' },
    ],
    newValue: '15.0',
    /** Префикс выражения поля "Adjust": "=" задаёт значение выделенных ячеек. */
    adjustPrefix: '=',
  },
  editorIdleTimeoutMs: 120000,
  /** Раскрытие узла дерева и клик по мапе: одна попытка внутри повторов до editorTimeoutMs. */
  treeNodeTimeoutMs: 30000,
  editorTimeoutMs: 120000,
  /** Редактор открывается дважды, а draft создаётся через редактор: это бывает дольше нескольких минут. */
  testTimeoutMs: 900000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editsSaved: '3.1 Сохранились все изменения, внесённые в мапу 1 и мапу 2.',
  },
};
