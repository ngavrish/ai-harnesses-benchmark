const CASE_ID = 'AA-900754-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900754-001: принятие дисклеймера открывает demo-профиль с той же раскладкой ECU Editor,
 * что у обычного профиля; в меню профиля только "Release notes" и "Switch configuration".
 */
export const DEMO_ACCEPT_LAYOUT = {
  caseId: CASE_ID,
  title:
    'Принятие дисклеймера открывает demo-профиль с раскладкой обычного профиля и урезанным меню профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный public-профиль техника A — эталон раскладки (общие данные стенда: только чтение). */
  regularProfileName: 'AAT-REAL ECMTCM 1',
  /**
   * Папка Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию: "AAT-REAL …" стоят сразу за
   * папками, а не в конце списка.
   */
  publicFolderRoute: `/wp/ecuProfile/list/public/${CAL_ID}?sortBy=name&sortDir=desc`,
  editorRoute: '/wp/ecueditor/',
  /** Сколько ждать новой порции строк таблицы после прокрутки. */
  rowPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  rowScrollAttempts: 3,
  /** Сколько порций таблицы догружать в поисках строки. */
  maxListPortions: 15,
  /** Сколько раз открывать папку заново, если порция оборвалась и строки нет. */
  folderOpenAttempts: 2,
  /** Прокрутка колёсиком над последней строкой таблицы. */
  wheelPx: 2000,
  acceptButton: 'Accept',
  demoProfileTitle: 'Demo ECU Profile',
  /** Пункты меню demo-профиля по ответу заказчика 04.12.2026. */
  demoMenuItems: ['Release notes', 'Switch configuration'],
  /** Пункты меню обычного профиля, которых нет у demo-профиля (Expected results 2.1). */
  absentMenuItems: [
    'Profile info',
    'Create editable copy',
    'Create a copy',
    'Profile settings',
    'Manage tiers',
  ],
  /**
   * Области экрана ECU Editor, у которых положение и размер не зависят от профиля: шапка, логотип,
   * название портала, левая панель, поиск, дерево мап, кнопка сворачивания панели, область мапы.
   */
  layoutRegions: [
    '.ecu-editor-navbar .main-navbar',
    '.ecu-editor-navbar .logo',
    '.ecu-editor-navbar app-portal-title',
    '.ecu-editor-container .menu-panel',
    '.menu-panel .search-container',
    '.menu-panel .menu-body',
    '.ecu-editor-container .map-container',
    '.menu-panel .menu-hide-button',
  ],
  /**
   * Кнопки шапки справа: ширина и x зависят от длины имени профиля и плашки READ-ONLY public-профиля,
   * поэтому сравниваются вертикаль, высота, правый край меню и порядок.
   */
  headerControls: {
    exit: '.ecu-editor-exit-menu__button',
    menu: '.ecu-editor-main-menu .dropdown-toggle',
  },
  /** Загрузка редактора (профиль и дерево мап) и создание demo-профиля. */
  editorTimeoutMs: 120000,
  /** Одна попытка открыть меню профиля внутри повторов до editorTimeoutMs. */
  menuAttemptMs: 10000,
  /** Вход, визард, создание demo-профиля и два редактора. */
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    demoOpened:
      '2.1 Открывается demo-профиль; расположение элементов такое же, как у обычного профиля, за исключением меню профиля: в нём нет пунктов "Profile info", "Create editable copy" ("Create a copy"), "Profile settings" и "Manage tiers"; вместо названия профиля отображается "Demo ECU Profile".',
  },
};
