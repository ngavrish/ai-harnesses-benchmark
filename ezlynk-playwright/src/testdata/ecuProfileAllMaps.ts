import { createRunName } from './runData.js';

const CASE_ID = 'AA-900683-001';

/** Мапа-образец: корень дерева ("ECM MAPS"/"TCM MAPS"), путь от корня (последний элемент — сама мапа), тип. */
export type SampleMap = { root: string; path: string[]; kind: 'parameter' | 'table' };

/**
 * Данные кейса AA-900683-001: в собственном draft-профиле ECM+TCM в ECU Editor доступны все мапы.
 */
export const ECU_PROFILE_ALL_MAPS = {
  caseId: CASE_ID,
  title: 'В своём профиле в ECU Editor доступны все мапы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Профиль из кейса. На стенде он в PUBLIC и используется другими кейсами (общие данные: только
   * открывается и копируется); собственный draft-профиль кейса — его копия с меткой прогона.
   */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя собственного draft-профиля с меткой прогона: копии параллельных прогонов не пересекаются. */
  copyName: createRunName('AAT-REAL ECMTCM 1 AA-900683'),
  /** Корни дерева мап профиля с модулями ECM и TCM. */
  mapRoots: ['ECM MAPS', 'TCM MAPS'],
  /** Тир, в который входят все мапы конфигураций профиля. */
  fullAccessTier: 'Full access',
  /** Мапы-образцы обоих модулей, которые открываются из дерева. */
  sampleMaps: [
    {
      root: 'ECM MAPS',
      path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
      kind: 'table',
    },
    { root: 'TCM MAPS', path: ['RPM Limits'], kind: 'parameter' },
  ] satisfies SampleMap[],
  /** Узлы дерева мап: заголовок каждого узла имеет id `main_menu_<id каталога>_title`. */
  treeNodeTitles: '.root-catalog [id^="main_menu_"][id$="_title"]',
  api: {
    /** Каталог мап профиля и его тиры; запрос требует xsrf-заголовок. */
    profileMaps: '/api/ECUProfileMaps/',
  },
  editorTimeoutMs: 120000,
  /** Copy-редактор и редактор draft-профиля открываются по очереди. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    allMaps: '1.1 Доступны все мапы.',
  },
};
