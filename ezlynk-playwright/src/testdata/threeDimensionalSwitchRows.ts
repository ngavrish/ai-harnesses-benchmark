import { createRunName } from './runData.js';

const CASE_ID = 'AA-900732-001';

/**
 * Данные кейса AA-900732-001: кнопка "Switch rows and columns" меняет местами строки и столбцы таблицы
 * мапы с 3D-графиком "Torque to Fuel Qty (EOM0)".
 */
export const THREE_DIMENSIONAL_SWITCH_ROWS = {
  caseId: CASE_ID,
  title: 'Расположение строк и столбцов в мапе с 3D-графиком меняется',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только для чтения),
   * а данные этой мапы испорчены прежними прогонами. Поэтому черновик делается из "AAT-REAL pub 5"
   * (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, конфигурации по умолчанию).
   */
  copyName: createRunName('AA-900732 draft'),
  /** Подсказка (title) кнопки перестановки строк и столбцов. */
  switchButtonTitle: 'Switch rows and columns',
  /** Подписи единиц осей до перестановки: X — крутящий момент, Y — обороты. */
  units: { x: 'lb*ft', y: 'RPM' },
  /** Размер таблицы мапы: 16 значений по каждой оси. */
  axisSize: 16,
  /**
   * Подсветка включённой кнопки (ng-style): style="background-color: rgb(221, 241, 250)". Тот же цвет
   * даёт наведение мыши, поэтому проверяется атрибут style, а не вычисленный цвет.
   */
  highlightStyle: /background-color:\s*rgb\(221,\s*241,\s*250\)/,
  /** Время, за которое таблица перерисовывается после нажатия кнопки. */
  switchTimeoutMs: 15000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    transposed:
      '3.1 Таблица мапы транспонирована: оси X и Y поменялись местами, кнопка "Switch rows and columns" подсвечена.',
  },
};
