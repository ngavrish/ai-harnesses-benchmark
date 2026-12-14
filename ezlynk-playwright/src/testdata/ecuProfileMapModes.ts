import { createRunName } from './runData.js';

const CASE_ID = 'AA-900678-001';

/** Тип мапы: параметрическая (поля значений) или таблица ячеек (3D, осевая с 2D-графиком). */
export type CaseMapKind = 'parameter' | 'table';

/** Мапа кейса: имя, путь в дереве "ECM MAPS" (последний элемент — сама мапа) и тип. */
export type CaseMap = { name: string; path: string[]; kind: CaseMapKind };

/**
 * Данные кейса AA-900678-001: мапы разных типов открываются только для чтения в public-профиле
 * и в режиме редактирования в draft-профиле.
 */
export const ECU_PROFILE_MAP_MODES = {
  caseId: CASE_ID,
  title:
    'Мапы разных типов открываются только для чтения в public-профиле и в режиме редактирования в draft-профиле',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Собственный публичный профиль техника A (общие данные стенда: только открывается). */
  publicProfileName: 'AAT-REAL ECMTCM public',
  /** Публичный источник draft-профиля (общие данные стенда: только открывается и копируется). */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя draft-профиля из кейса с меткой прогона: копии параллельных прогонов не пересекаются. */
  copyName: createRunName('AA-900678 draft'),
  maps: [
    { name: 'Vehicle Speed Limits', path: ['Vehicle Speed Limits'], kind: 'parameter' },
    {
      name: 'Torque to Fuel Qty (EOM0)',
      path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
      kind: 'table',
    },
    {
      name: 'Torque axis Tq to Fuel Qty (EOM0)',
      path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
      kind: 'table',
    },
  ] satisfies CaseMap[],
  readOnlyText: 'READ-ONLY MODE',
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
  },
  /** Одна попытка клика по узлу дерева внутри повторов до editorTimeoutMs. */
  treeClickTimeoutMs: 30000,
  editorTimeoutMs: 120000,
  /** Copy-редактор, public-редактор и draft-редактор открываются по очереди. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicReadOnly: '1.1 Профиль открыт в режиме Read-only.',
    mapsReadOnly: '2.1 Все мапы открываются в режиме только для чтения.',
    draftEditMode: '3.1 Профиль открыт в режиме редактирования.',
    mapsEditable: '4.1 Все мапы открываются в режиме редактирования.',
  },
};
