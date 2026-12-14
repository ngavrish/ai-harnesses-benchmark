const CASE_ID = 'AA-900519-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900519-001: шаг "2. Upload binary files" визарда замены профиля требует BIN-файл
 * и после загрузки показывает вопрос OEM и "Perform file corrections".
 */
export const ECU_PROFILE_REPLACE_UPLOAD_REQUIRED = {
  caseId: CASE_ID,
  title:
    '"Upload binary files" визарда замены требует BIN-файл и показывает OEM и correction-контролы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  replaceOption: 'Replace profile',
  nextButton: 'Next',
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
  },
  useExistingLabel: /^\s*Use existing file\s*$/,
  oemQuestion: /^\s*Is this file OEM\?\s*$/,
  correctionsLabel: /^\s*Perform file corrections\s*$/,
  noFileError: /^\s*Please specify at least one binary file\s*$/,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Пароль тестового аккаунта для окна "Download confirmation". */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Файлы профиля "AAT-REAL ECMTCM 1" по модулю. */
  files: {
    ecm: {
      name: 'F1112C67E.bin',
      calibrationBlock: /^\s*ECM calibration file\s*$/i,
      uploadBlock: /^\s*ECM binary file\s*$/i,
      validatePath: '/api/File/ValidateEcmFile',
    },
    tcm: {
      name: 'F1112C67T.bin',
      calibrationBlock: /^\s*TCM calibration file\s*$/i,
      uploadBlock: /^\s*TCM binary file\s*$/i,
      validatePath: '/api/File/ValidateTcmFile',
    },
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Засеянные "AAT-REAL …" при сортировке по имени по убыванию стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  api: { passwordSecret: '/api/web-application/operation/secret/password' },
  /** Сколько порций таблицы папки догружать прокруткой в поисках строки. */
  maxListPortions: 15,
  /** Сколько ждать новой порции строк после прокрутки. */
  rowPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  rowScrollAttempts: 3,
  /** Сколько раз открывать папку заново, если строка не нашлась. */
  folderOpenAttempts: 2,
  /** Прокрутка колёсиком над последней строкой таблицы. */
  wheelPx: 2000,
  listTimeoutMs: 60000,
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Replace profile".',
    optionStep:
      '2.1 Открывается шаг "1. Choose replacement option"; "Create a new profile" выбран по умолчанию.',
    uploadStep:
      '3.1 Открывается шаг "2. Upload binary files" с блоками "ECM BINARY FILE" и "TCM BINARY FILE"; в каждом блоке есть область загрузки и выключенный по умолчанию чекбокс "Use existing file" для имеющегося у исходного профиля модуля.',
    noFileError:
      '4.1 Рядом с кнопкой отображается ошибка "Please specify at least one binary file", и переход не выполняется.',
    fileDialog: '5.1 Открывается диалоговое окно выбора файла операционной системы.',
    ecmFile:
      '6.1 В ECM-блоке отображается имя выбранного файла, поле "Is this file OEM?" без выбранного тоггла и выключенный "Perform file corrections".',
    tcmFile:
      '7.1 В TCM-блоке отображается имя перетащенного файла, поле "Is this file OEM?" без выбранного тоггла и выключенный "Perform file corrections".',
  },
};
