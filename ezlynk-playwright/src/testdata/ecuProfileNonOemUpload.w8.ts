import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900410-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900410-001: не-OEM файлы из визарда "Upload ECU Profile" ECU Editor. */
export const ECU_PROFILE_NON_OEM_UPLOAD = {
  caseId: CASE_ID,
  title: 'Не-OEM файлы открывают шаг "4. Select configuration"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900410 profile" с меткой прогона: параллельные прогоны не пересекаются. */
  profileName: createRunName('AA-900410 profile'),
  /** Год из шага 4 кейса; остальные поля машины выбираются по столбцу "Applicable Vehicles" таблицы PUBLIC. */
  year: '2012',
  make: 'Ford',
  menu: { open: 'Open ECU Profile', upload: 'Upload ECU Profile' },
  fields: {
    make: 'Make',
    year: 'Year',
    model: 'Model',
    engine: 'Engine',
    transmission: 'Transmission',
    calId: 'Cal ID',
  },
  stepTitles: {
    vehicles: /^\s*1\. Choose applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  noBinaryError: /^\s*Please specify at least one binary file\s*$/,
  draftRootCrumbs: ['Draft ECU Profiles', CAL_ID],
  infoTab: /^\s*info\s*$/i,
  configurationTypes: ['ECM configuration type', 'TCM configuration type'],
  routes: {
    editor: '/wp/ecueditor',
    publicRoot: '/wp/ecuProfile/list/public',
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    /** Запрос создания профиля, который отправляет визард по кнопке "Create". */
    createProfile: '/api/ECUProfile',
  },
  /** Видимость галочки выбранного пункта списка конфигураций (у невыбранных opacity 0). */
  checkIconOpacity: '1',
  fileTransferTimeoutMs: 150000,
  listTimeoutMs: 60000,
  /** Сколько всего догружать порции списка прокруткой в поисках своей строки. */
  listScrollDeadlineMs: 150000,
  /** Сколько ждать новой порции строк после одной прокрутки. */
  listPortionTimeoutMs: 15000,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  listWheelPx: 2000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    vehicles:
      '2.1 Открывается визард на шаге "1. Choose applicable vehicles"; отображается только поле "Make".',
    year: '3.1 После выбора "Make" отображается поле "Year".',
    model: '4.1 После выбора "Year" отображается поле "Model".',
    engine: '5.1 После выбора "Model" отображается поле "Engine".',
    transmission: '6.1 После выбора "Engine" отображается поле "Transmission".',
    calId:
      '7.1 После выбора "Transmission" отображается нередактируемое поле "Cal ID" со значением "F_SUPERDUTY_1112_67LCA".',
    nameStep: '8.1 Открывается шаг "2. Enter ecu profile name".',
    uploadStep:
      '10.1 Открывается шаг "3. Upload binary files" с блоками "ECM BINARY FILE" и "TCM BINARY FILE".',
    noBinary:
      '11.1 Рядом с кнопкой "Next" отображается ошибка "Please specify at least one binary file"; шаг не изменяется.',
    ecmUploaded:
      '12.1 В блоке "ECM BINARY FILE" отображаются невыбранное поле "Is this file OEM?" и выключенный переключатель "Perform file corrections".',
    tcmUploaded:
      '13.1 В блоке "TCM BINARY FILE" отображаются невыбранное поле "Is this file OEM?" и выключенный переключатель "Perform file corrections".',
    ecmNo:
      '14.1 В ECM-блоке выбран "No"; переключатель "Perform file corrections" автоматически включён.',
    tcmNo:
      '15.1 В TCM-блоке выбран "No"; переключатель "Perform file corrections" автоматически включён.',
    configurationStep:
      '16.1 Открывается шаг "4. Select configuration" со списками "ECM CONFIGURATION" и "TCM CONFIGURATION".',
    ecmNoConfiguration:
      '17.1 Рядом с "No configuration" в списке "ECM CONFIGURATION" отображается иконка галочки.',
    tcmNoConfiguration:
      '18.1 Рядом с "No configuration" в списке "TCM CONFIGURATION" отображается иконка галочки.',
    detailsStep: '19.1 Открывается шаг "5. Add details".',
    createAsStep:
      '20.1 Открывается шаг "6. Create as"; выбран "DRAFT PROFILE" и включён "Open in Editor".',
    infoOpened: '22.1 В текущей вкладке открыта вкладка "INFO" созданного профиля.',
    inDraftRoot: '22.2 Профиль находится в корневой папке своего Cal ID на вкладке "DRAFT (M)".',
    noConfigurationTypes:
      '22.3 Поля "ECM configuration type" и "TCM configuration type" отсутствуют, поскольку в обоих списках выбрана "No configuration".',
  },
};
