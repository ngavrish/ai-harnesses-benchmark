const CASE_ID = 'AA-900308-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка варианта харнеса и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${process.env.BENCH_VARIANT || 'unknown'}-r0` };

/** Данные кейса AA-900308-001: опция "Switch configuration" в меню 3dot есть только у собственных редактируемых профилей. */
export const ECU_PROFILE_SWITCH_CONFIG_OPTION = {
  caseId: CASE_ID,
  title:
    'Опция "Switch configuration" в меню 3dot доступна только собственным редактируемым public- и draft-профилям',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя создаваемого OEM-профиля (только ECM-файл, OEM "Yes") с меткой варианта и повтора. */
  get oemProfileName(): string {
    return `AA-900308 OEM ${runLabel.suffix}`;
  },
  /** Владелец OEM-профиля в столбце "Owner" — компания техника A. */
  oemProfileOwner: 'autotester',
  /** Собственный редактируемый public-профиль техника A в корне папки Cal ID вкладки PUBLIC. */
  ownPublicProfile: { name: 'AAT-REAL ECMTCM 1', owner: 'autotester' },
  /** Редактируемый public-профиль техника B, расшаренный технику A. */
  foreignPublicProfile: { name: 'AAT-REAL B rated', owner: 'AAT-ECU Tech B' },
  /** Собственный редактируемый draft-профиль корня той же папки Cal ID вкладки DRAFT. */
  draftProfile: { name: 'AAT-REAL AA-900675 copy', owner: 'autotester' },
  /** ECM-файл профиля "AAT-REAL ECMTCM 1": замена файла "AAT-PREP SD OEM ECM.bin" из заявки PREP-FILE-1. */
  ecmFileName: 'F1112C67E.bin',
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  ecmUploadBlock: /^\s*ECM binary file\s*$/i,
  publicTab: /^\s*public\b/i,
  oemYes: /^\s*Yes\s*$/,
  /** Плашка OEM-профиля в строке таблицы папки; у редактируемых профилей её нет. */
  oemBadge: 'NOT EDITABLE',
  notEditableBadge: /^\s*NOT EDITABLE\s*$/,
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  switchConfigOption: 'Switch configuration',
  /** Последний пункт меню 3dot любого профиля: после его появления дропдаун дорисован. */
  lastMenuItem: 'Delete',
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    details: /^\s*\d\. Add details\s*$/i,
    createAs: /^\s*\d\. Create as\s*$/i,
  },
  routes: {
    /** Таблица всех Cal ID вкладки PUBLIC раздела ECU Profiles. */
    publicRoot: '/wp/ecuProfile/list/public',
    /** Папка Cal ID на вкладке PUBLIC. */
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Папка Cal ID на вкладке DRAFT. */
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Папка Cal ID отсортирована по имени по убыванию: "AAT-REAL …" и "AA-900308 …" сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  /** Запросы, которые отправляет само приложение при действиях в UI: тест только ждёт их ответы. */
  api: {
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Проверка файла, создание и удаление профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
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
  loadTimeoutMs: 60000,
  /** Загрузка страницы стенда под нагрузкой. */
  appLoadTimeoutMs: 120000,
  /** Вход, скачивание ECM-файла, создание OEM-профиля и две папки Cal ID бывают дольше минуты каждое. */
  testTimeoutMs: 900000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
