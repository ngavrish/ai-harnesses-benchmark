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
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  api: {
    /** Полный список корня PUBLIC Cal ID: в корне больше 100 профилей и папок. */
    publicProfiles: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=500&skip=0`,
  },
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
