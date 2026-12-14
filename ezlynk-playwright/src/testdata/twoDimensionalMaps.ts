const CASE_ID = 'AA-900712-001';

/**
 * Данные кейса AA-900712-001: мапы с 2D-графиком, связанная и не связанная с другим 2D-графиком,
 * открываются в ECU Editor с таблицей значений и графиком по данным конфигурации профиля.
 */
export const TWO_DIMENSIONAL_MAPS = {
  caseId: CASE_ID,
  title:
    'Мапа с 2D-графиком, связанная и не связанная с другим 2D-графиком, показывает таблицу и график по данным конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Собственный публичный профиль техника A (общие данные стенда: только чтение, ничего не меняется). */
  profileName: 'AAT-REAL ECMTCM 1',
  /**
   * Мапа шага 1: 2D-мапа, ось X которой — другая 2D-мапа дерева
   * ("Fuel Flow axis FPR Fuel Flow to Curr Conv", её использует только эта мапа).
   */
  linkedMap: {
    name: 'FPR Fuel Flow to Current Conversion',
    catalogId: 247740,
    path: ['Injection Pressure', 'Regulator Control', 'FPR Fuel Flow to Current Conversion'],
    axisMapCatalogId: 247260,
  },
  /**
   * Мапа шага 2: осевая 2D-мапа, её данные использует только 3D-таблица "Injection Duration";
   * другого 2D-графика у неё нет.
   */
  standaloneMap: {
    name: 'Fuel axis Injection Duration',
    catalogId: 246899,
    path: ['Axis', 'Fuel axis Injection Duration'],
  },
  /** Допуск положения точки графика, px. */
  chartTolerancePx: 0.5,
  /** Время, за которое редактор отрисовывает открытую мапу. */
  mapRenderTimeoutMs: 60000,
  /** Одна попытка клика по узлу дерева внутри повторов. */
  treeClickTimeoutMs: 30000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    linkedMap:
      '1.1 Мапа открывается; таблица значений и 2D-график соответствуют данным конфигурации профиля.',
    standaloneMap:
      '2.1 Мапа открывается; таблица значений и 2D-график соответствуют данным конфигурации профиля.',
  },
};

/** Мапа кейса с путём в дереве "ECM MAPS". */
export type TwoDimensionalCaseMap = {
  name: string;
  catalogId: number;
  path: string[];
  axisMapCatalogId?: number;
};
