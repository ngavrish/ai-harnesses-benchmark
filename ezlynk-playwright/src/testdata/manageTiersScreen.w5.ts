const CASE_ID = 'AA-900696-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900696-001: экран "Manage tiers" собственного профиля в ECU Editor. */
export const MANAGE_TIERS_SCREEN = {
  caseId: CASE_ID,
  title:
    'Экран "Manage tiers" содержит два нередактируемых тира "Basic access" и "Full access" и кастомные тиры профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Собственный профиль техника A (общие данные стенда — только просмотр). */
  profileName: 'AAT-REAL ECMTCM 1',
  /** Тиры по умолчанию: без меню 3dot, чекбоксы мап недоступны. */
  defaultTiers: ['Basic access', 'Full access'],
  /** Кастомные тиры профиля из Test Data кейса; чужие тиры других прогонов игнорируются. */
  customTiers: ['Tier #1', 'Tier #3'],
  /** Кастомный тир, на котором открывается меню 3dot и проверяются чекбоксы. */
  inspectedTier: 'Tier #1',
  /** Пункты меню 3dot кастомного тира из 4.1. */
  tierMenuOptions: ['Rename', 'Clone', 'Remove'],
  /** Корень дерева мап на экране "Manage tiers". */
  mapsRoot: 'ECM MAPS',
  screenTitle: 'Manage tiers for AAT-REAL ECMTCM 1',
  menu: { profileInfo: 'Profile info', manageTiers: 'Manage tiers' },
  options: { openInEditor: 'Open in Editor' },
  /** Префикс test-id строки профиля в таблице папки. */
  profileRowIdPrefix: 'ecu_profile_id_',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько ждать новой порции строк после одной прокрутки: три попытки дольше обрыва запроса шлюзом (30 с). */
  listPortionTimeoutMs: 12000,
  /** Сколько раз открывать папку заново, если строки нет (оборванная порция не перезапрашивается). */
  folderOpenAttempts: 3,
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Сортировка по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
    folderQuery: '?sortBy=name&sortDir=desc',
    editor: '/wp/ecueditor/',
  },
  /** Порция списка папки, которую запрашивает само приложение при открытии страницы. */
  listPortionPattern: /\/api\/ecuprofile\/list\//i,
  /** Ответ стенда на запрос порции, отправленный приложением. */
  listResponseTimeoutMs: 60000,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  /** Экран "Manage tiers" загружает тиры и дерево мап дольше тайм-аута метода по умолчанию. */
  screenTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menuHasManageTiers: '2.1 Открывается меню профиля с опцией "Manage tiers".',
    tiersShown:
      '3.1 Экран содержит два тира по умолчанию "Basic access" и "Full access" и кастомные тиры профиля.',
    defaultTiersNoMenu: '3.1 У тиров по умолчанию нет меню 3dot (нередактируемые).',
    defaultTiersCheckboxesDisabled:
      '3.1 Чекбоксы мап тиров по умолчанию недоступны (нередактируемые).',
    addTier: '4.1 Доступно создание тира кнопкой "+".',
    tierMenu: '4.1 В меню 3dot тира доступны опции "Rename", "Clone" и "Remove".',
    // Итоговый текст 4.1 (чекбоксы мап) — expectedResult фикстуры из uiExpectedResults.json.
  },
};
