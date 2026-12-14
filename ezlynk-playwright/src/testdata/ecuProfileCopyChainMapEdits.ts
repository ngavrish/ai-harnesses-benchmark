import { createRunEmail, createRunName } from './runData.js';

const CASE_ID = 'AA-900763-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Мапа кейса: путь в дереве "ECM MAPS" (последний элемент — имя мапы). */
export type CaseMap = { path: string[] };

/** Ячейка таблицы мапы: y — строка, x — столбец (id ячейки sheet-map-cell-<y>-<x>). */
export type CaseCell = { y: number; x: number; label: string };

/**
 * Данные кейса AA-900763-001: копия профиля 1 у техника B содержит правки мап 1–4, а у техника A
 * остаётся только профиль 1 с правками мап 1 и 2.
 */
export const ECU_PROFILE_COPY_CHAIN_MAP_EDITS = {
  caseId: CASE_ID,
  title:
    'Копия профиля у техника B содержит изменения мап 1–4, а у техника A остаётся только профиль 1',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          '"AAT-REAL ECMTCM 1" на стенде публичный (в ECU Editor только чтение), и его данные изменены ' +
          'прежними прогонами ("Vehicle Speed Limit 1" уже 85). Профиль 1 — собственная копия ' +
          '"AAT-REAL pub 5" с меткой прогона (тот же Cal ID, ECM+TCM, значение 81); после правок и "Exit" ' +
          'она публикуется, потому что "Share with technician" доступен только опубликованному профилю.',
      },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется и ' +
          'подтверждается на адресе MAIL_IMAP_USER с меткой +aa900763-techb[-N]-<метка прогона>.',
      },
    ],
  },
  calId: CAL_ID,
  /** Шаблон профиля 1: публичный профиль техника A с исходными значениями мап. */
  templateName: 'AAT-REAL pub 5',
  /** Профиль 1 прогона. */
  profileName: createRunName('AA-900763 profile1'),
  /** Копия профиля 1 техника B (имя из кейса "profile1_copy" с меткой прогона). */
  copyName: createRunName('profile1_copy'),
  /**
   * Email техника B: <ящик IMAP>+aa900763-techb[-N]-<метка прогона>@<домен ящика>.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    return createRunEmail(attempt > 1 ? `aa900763-techb-${attempt}` : 'aa900763-techb');
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900763 tech B', phone: '+12025550763' },
  /** Мапа 1: "Vehicle Speed Limits", параметр 81 → 85. */
  speedLimits: {
    map: { path: ['Vehicle Speed Limits'] } as CaseMap,
    parameter: 'Vehicle Speed Limit 1',
    initialValue: '81',
    newValue: '85',
  },
  /** Мапа 2: "Torque to Fuel Qty (EOM0)", строка 600 RPM, первый столбец (ось X = 0). */
  fuelQuantity: {
    map: {
      path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
    } as CaseMap,
    cell: { y: 1, x: 0, label: '600' } as CaseCell,
  },
  /** Мапы 3 и 4: оси "Torque axis Tq to Fuel Qty" (EOM1/EOM3), первая строка, первый столбец. */
  axisMaps: [
    { path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM1)'] },
    { path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM3)'] },
  ] as CaseMap[],
  axisCell: { y: 0, x: 0, label: '' } as CaseCell,
  /** Выражение поля "Adjust": прибавить 1 к выделенной ячейке. */
  increment: 1,
  adjustPrefix: '+',
  mapRoot: 'ECM MAPS',
  menu: { copy: 'Copy', openInEditor: 'Open in Editor', delete: 'Delete' },
  deleteItemModalTitle: /^\s*delete 1 item\s*$/i,
  routes: {
    editor: '/wp/ecueditor/',
    ecuProfiles: '/wp/ecuProfile/list/public',
    /**
     * Формирует путь корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь страницы.
     */
    buildRoot: (kind: 'public' | 'draft'): string => `/wp/ecuProfile/list/${kind}/${CAL_ID}`,
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    mapValue: '/api/ECUMapDataValue/',
    /**
     * Формирует путь списка корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь запроса с параметрами UI (без них стенд не возвращает профили).
     */
    buildList: (kind: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${kind}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=200&skip=0`,
  },
  editorTimeoutMs: 120_000,
  treeClickTimeoutMs: 8_000,
  /** Ожидание заголовка выбранной мапы до перезагрузки вкладки редактора. */
  mapLoadTimeoutMs: 60_000,
  /** Выбор мапы с перезагрузками вкладки редактора, если стенд не отдал мапу. */
  mapSelectTimeoutMs: 360_000,
  apiTimeoutMs: 120_000,
  copyTimeoutMs: 180_000,
  /** Регистрация техника B по письму, две копии, пять открытий ECU Editor, публикация и шара. */
  testTimeoutMs: 1_500_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    techA: '4.1 У техника A доступен только профиль 1; изменения мап 1 и 2 сохранились.',
    techB:
      '4.2 У техника B доступны профиль 1 (изменения мап 1 и 2 сохранились) и profile1_copy (изменения мап 1, 2, 3 и 4 сохранились).',
  },
};
