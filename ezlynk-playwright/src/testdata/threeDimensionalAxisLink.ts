const CASE_ID = 'AA-900733-001';

/**
 * Данные кейса AA-900733-001: переход по ссылке на ось мапы с 3D-графиком открывает осевую мапу,
 * связанную с 3D-графиком.
 */
export const THREE_DIMENSIONAL_AXIS_LINK = {
  caseId: CASE_ID,
  title: 'Переход по ссылке на ось открывает мапу с осью, связанной с 3D-графиком',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Мапа с 3D-графиком кейса (путь в дереве "ECM MAPS"). */
  map: {
    name: 'Torque to Fuel Qty (EOM0)',
    catalogId: 247572,
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
  },
  /** Осевая мапа кейса: ось X (lb*ft) мапы с 3D-графиком. */
  axisMap: { name: 'Torque axis Tq to Fuel Qty (EOM0)' },
  /** Подсказка ссылки на ось X над таблицей мапы. */
  axisLinkTitle: 'Edit linked X-axis map',
  /** Параметр адреса редактора с id открытой мапы. */
  mapIdParam: 'mapId',
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    axisMapOpened: '3.1 Открывается мапа с осью, связанной с 3D-графиком.',
  },
};
