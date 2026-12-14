const CASE_ID = 'AA-900720-001';

/**
 * Данные кейса AA-900720-001: мапа с 3D-графиком открывается в ECU Editor с таблицей значений
 * и 3D-графиком по данным конфигурации профиля.
 */
export const THREE_DIMENSIONAL_MAP = {
  caseId: CASE_ID,
  title: 'Мапа с 3D-графиком открывается с таблицей значений и графиком по данным конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Профиль техника A (на стенде публичный; общие данные: только чтение, ничего не меняется). */
  profileName: 'AAT-REAL ECMTCM 1',
  /** 3D-мапа кейса: тип Z, оси X (lb*ft) и Y (RPM), значения mm3. */
  map: {
    name: 'Torque to Fuel Qty (EOM0)',
    catalogId: 247572,
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
  },
  /** Тип 3D-мапы в данных конфигурации. */
  mapType: 'Z',
  /** Id canvas, на котором редактор строит 3D-график. */
  plotCanvasId: '3dplot-canvas',
  /**
   * Наименьшее число разных цветов на снимке canvas отрисованного 3D-графика (поверхность, сетка,
   * подписи осей); у пустого canvas — 1–2 цвета.
   */
  minPlotColors: 100,
  /** Время, за которое редактор строит 3D-график открытой мапы. */
  plotTimeoutMs: 60000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    mapOpened:
      '2.1 Мапа открывается; таблица значений и 3D-график соответствуют данным конфигурации профиля.',
  },
};
