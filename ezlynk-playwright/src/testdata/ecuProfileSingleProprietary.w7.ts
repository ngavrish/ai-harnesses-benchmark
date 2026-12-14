import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900429-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900429-001: один не-OEM модуль создаёт редактируемый профиль с типом конфигурации. */
export const ECU_PROFILE_SINGLE_PROPRIETARY = {
  caseId: CASE_ID,
  title: 'Один не-OEM модуль создаёт редактируемый профиль с типом конфигурации',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900429 profile" с меткой прогона, чтобы параллельные прогоны не пересекались. */
  get profileName(): string {
    return createRunName('AA-900429 profile');
  },
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  info: {
    tab: /^\s*info\s*$/i,
    profileType: 'Profile type',
    proprietary: /^\s*Proprietary\s*$/,
    ecmBadge: /^\s*ECM\s*$/,
    ecmConfigurationType: 'ECM configuration type',
    ecmConfiguration: /^\s*Default\s*$/,
  },
  options: { openInEditor: /^\s*Open in Editor\s*$/, delete: /^\s*Delete\s*$/ },
  routes: {
    /** INFO созданного профиля: папка (public/draft), Cal ID и id профиля. */
    infoPage: new RegExp(`/wp/ecuProfile/list/(public|draft)/${CAL_ID}/profile/(\\d+)/info(\\?|$)`),
    /** Таблица всех Cal ID вкладки PUBLIC раздела ECU Profiles. */
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  /** Запросы, которые отправляет само приложение при действиях в UI: тест только ждёт их ответы. */
  api: {
    createProfile: '/api/ECUProfile',
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    deleteItems: '/api/ecuProfileItems/delete',
  },
  publicTab: /^\s*public\b/i,
  reviewTitle: /^\s*1\. Review applicable vehicles\s*$/i,
  ecmBadge: /^\s*ECM\s*$/,
  /** Клик по только что показанной кнопке визарда теряется в течение этой задержки. */
  buttonClickDelayMs: 300,
  /** Скачивание, проверка файла и создание профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  /** Сколько ждать загрузки вкладки INFO и ответа на удаление в уборке. */
  appLoadTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    defaultChecked: '1.1 Default-конфигурация отмечена иконкой галочки.',
    infoOpened: '5.1 В текущей вкладке открыта "INFO" созданного профиля.',
    profileType: '5.2 В "Profile type" отображается одна строка "Proprietary" с плашкой "ECM".',
    configurationType: '5.3 Поле "ECM configuration type" отображает "Default".',
    menuOption: '6.1 В дропдауне присутствует опция "Open in Editor".',
  },
};
