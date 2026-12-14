import { createRunName } from './runData.js';

const CASE_ID = 'AA-900673-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Имя черновой копии кейса с меткой прогона: одно на воркер, у параллельных прогонов разное. */
const PROFILE_NAME = createRunName('AA-900673 draft');

/**
 * Данные кейса AA-900673-001: при "ECU Editor" = "Yes" в ECU Editor доступен весь функционал.
 */
export const ECU_PROFILE_EDITOR_ACCESS = {
  caseId: CASE_ID,
  title: 'При "ECU Editor" = "Yes" в ECU Editor доступен весь функционал',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /**
   * Источник копии. "AAT-REAL ECMTCM 1" на стенде — PUBLIC-профиль с испорченными данными мап
   * (ось X мапы EOM0 = 0, 12, 100…: столбца 11 нет, строка 600 уже 15.0). "AAT-REAL pub 5" — тот же
   * Cal ID, модули ECM и TCM, те же конфигурации по умолчанию и исходные данные мап.
   */
  sourceProfileName: 'AAT-REAL pub 5',
  profileName: PROFILE_NAME,
  options: { openInEditor: 'Open in Editor', delete: 'Delete' },
  createButton: 'Create',
  mapRoot: 'ECM MAPS',
  map1: { name: 'Vehicle Speed Limits', path: ['Vehicle Speed Limits'] },
  map2: {
    name: 'Torque to Fuel Qty (EOM0)',
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
    rowHeader: '600',
    columnHeader: '11',
    adjustInput: '=15.0',
    value: '15.0',
  },
  favoritesFilter: 'Favorites',
  notesOption: 'Notes',
  notesTitle: /^\s*Notes\s*$/i,
  manageTiersOption: 'Manage tiers',
  manageTiersTitle: new RegExp(
    `^\\s*Manage tiers for ${PROFILE_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
  ),
  /**
   * Текст плейсхолдера об обращении в службу поддержки EzLynk для доступа к ECU Editor
   * (на английском и русском, с любым порядком слов).
   */
  supportPlaceholder:
    /contact\W+(?:\w+\W+){0,4}support|support\W+(?:\w+\W+){0,8}(?:access|ECU Editor)|служб\S*\s+поддержки/i,
  routes: {
    onboarding: '/wp/onboarding',
    ecuProfiles: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    editor: '/wp/ecueditor/',
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    mapValue: '/api/ECUMapDataValue/',
    favorite: '/api/ECUProfileMap/',
    /** Список корня Cal ID с параметрами интерфейса: без них стенд возвращает только папки. */
    buildList: (folder: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${folder}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0`,
  },
  deleteModalTitle: /^\s*DELETE 1 item\s*$/i,
  apiTimeoutMs: 120000,
  /** Попытки ввода значения ячейки: повтор только после ответа стенда 5xx. */
  saveAttempts: 2,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  /** Раскрытие узла дерева: одна попытка внутри повторов до editorTimeoutMs. */
  treeNodeTimeoutMs: 30000,
  /** Прокрутка списка папки Cal ID за один шаг подгрузки и ожидание следующей порции строк. */
  listScrollPx: 3000,
  listPageTimeoutMs: 3000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editMode: '1.1 Профиль открыт в режиме редактирования.',
    mapOpened: '3.1 Открывается выбранная мапа.',
    favorites: '4.1 Мапа отображается в "Favorites".',
    cellValue: '5.1 Ячейка содержит новое значение.',
    notes: '6.1 Открывается "Notes".',
    manageTiers: '8.1 Открывается "Manage tiers".',
    noPlaceholder:
      '8.2 Ни после одного действия не появляется плейсхолдер об обращении в службу поддержки EzLynk для доступа к ECU Editor.',
  },
};
