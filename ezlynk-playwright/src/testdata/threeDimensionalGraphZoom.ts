const CASE_ID = 'AA-900722-001';

/**
 * Данные кейса AA-900722-001: масштаб 3D-графика мапы "Torque to Fuel Qty (EOM0)" в ECU Editor
 * меняется кнопками на графике и колёсиком мыши.
 */
export const THREE_DIMENSIONAL_GRAPH_ZOOM = {
  caseId: CASE_ID,
  title: 'Масштаб 3D-графика меняется кнопками на графике и колёсиком мыши',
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
  /** Контейнер 3D-графика: id начинается с цифры, поэтому селектор по атрибуту. */
  plotContainer: '[id="3dplot-container"]',
  /** Кнопки масштаба на графике. */
  zoomButtons: {
    in: { name: 'увеличить', selector: '.map-panel-zoom-in-icon' },
    out: { name: 'уменьшить', selector: '.map-panel-zoom-out-icon' },
  },
  /** Прокрутка колёсика мыши над центром графика, px по вертикали. */
  wheelDeltaY: -300,
  /**
   * Наименьшее относительное изменение расстояния от камеры до графика: вручную одно нажатие кнопки
   * меняет его примерно на 10%, прокрутка на 300 px — на 17%; без действия — 0.
   */
  minZoomRatio: 0.03,
  /** Наибольший угол поворота камеры при изменении масштаба, градусы (масштаб не поворачивает график). */
  maxRotationDeg: 0.5,
  /** Наименьшее число изменившихся пикселей снимка графика после изменения масштаба. */
  minChangedPixels: 1000,
  /** Время, за которое график перерисовывается в новом масштабе. */
  zoomTimeoutMs: 15000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    buttonsZoom: '3.1 Масштаб графика меняется.',
    wheelZoom: '4.1 Масштаб графика меняется.',
  },
};
