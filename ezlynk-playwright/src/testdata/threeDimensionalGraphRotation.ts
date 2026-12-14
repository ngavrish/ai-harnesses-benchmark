const CASE_ID = 'AA-900721-001';

/**
 * Данные кейса AA-900721-001: 3D-график мапы "Torque to Fuel Qty (EOM0)" в ECU Editor вращается
 * при зажатой правой кнопке мыши.
 */
export const THREE_DIMENSIONAL_GRAPH_ROTATION = {
  caseId: CASE_ID,
  title: '3D-график вращается при зажатой правой кнопке мыши',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** 3D-мапа кейса (ECM MAPS → Injection Quantity → Main Injection). */
  map: {
    name: 'Torque to Fuel Qty (EOM0)',
    catalogId: 247572,
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
  },
  /** Имя uniform-матрицы вида (положение камеры), которую 3D-график передаёт WebGL при каждом кадре. */
  viewUniform: 'view',
  /** Перемещение курсора с зажатой правой кнопкой: из центра графика вправо шагами по stepPx. */
  drag: { steps: 10, stepPx: 10, button: 'right' as const },
  /** Наименьший угол поворота графика, градусы (на 100 px стенд поворачивает примерно на 60°). */
  minRotationDeg: 10,
  /** Допуск детерминанта матрицы поворота: |det − 1| меньше допуска — чистый поворот без масштаба. */
  rotationDetTolerance: 0.001,
  /** Наименьшее число изменившихся пикселей снимка графика после поворота. */
  minChangedPixels: 1000,
  /** Время, за которое график поворачивается вслед за курсором. */
  rotationTimeoutMs: 15000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    graphRotates: '3.1 График вращается.',
  },
};
