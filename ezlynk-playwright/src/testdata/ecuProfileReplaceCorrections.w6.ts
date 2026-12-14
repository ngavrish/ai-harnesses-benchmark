import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900526-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900526-001: новый профиль замены сохраняет выбранные correction-состояния ECM и TCM. */
export const ECU_PROFILE_REPLACE_CORRECTIONS = {
  caseId: CASE_ID,
  title: 'Новый профиль сохраняет выбранные correction-состояния ECM и TCM',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Имя исходного public-профиля "AA-900526 source" с меткой прогона. */
  sourceName: createRunName('AA-900526 source'),
  /** Конфигурации кейса, выбираемые на шаге "3. Select configuration". */
  configurations: {
    ecm: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    tcm: 'Ford 2011-2014 6.7L PK/CC - Transmission_091422',
  },
  moduleBadges: {
    ecm: /^\s*ECM\s*$/,
    tcm: /^\s*TCM\s*$/,
  },
  calibrationBlocks: {
    ecm: /^\s*ECM calibration file\s*$/i,
    tcm: /^\s*TCM calibration file\s*$/i,
  },
  oemQuestion: /^\s*Is this file OEM\?\s*$/,
  options: {
    copy: 'Copy',
    publish: 'Publish',
    replace: 'Replace profile',
  },
  publishStepTitles: {
    folder: /^\s*1\. Select folder to publish\s*$/i,
    confirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  removeOldProfile: /^\s*Remove old profile after replacement\s*$/,
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  infoTab: /^\s*info\s*$/i,
  filesTab: /^\s*binaries & configurations\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  /** Запросы, которые отправляет само приложение на действия в UI (их ответы ждёт тест). */
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
  },
  /** Копирование, публикация и замена на стенде бывают дольше минуты. */
  apiTimeoutMs: 150000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Replace profile".',
    optionStep: '2.1 Открывается шаг "1. Choose replacement option".',
    uploadStep: '3.1 Открывается шаг "2. Upload binary files".',
    ecmUploaded: '4.1 В ECM-блоке отображается имя файла и поле "Is this file OEM?".',
    ecmNo: '5.1 В ECM-блоке выбран "No", а corrections включён автоматически.',
    tcmUploaded: '6.1 В TCM-блоке отображается имя файла и поле "Is this file OEM?".',
    tcmNo: '7.1 В TCM-блоке выбран "No", а corrections включён автоматически.',
    corrections: '8.1 ECM corrections включён, TCM corrections выключен.',
    configurationStep: '9.1 Открывается шаг "3. Select configuration".',
    ecmConfiguration: '10.1 Выбранная ECM-конфигурация отмечена иконкой галочки.',
    tcmConfiguration: '11.1 Выбранная TCM-конфигурация отмечена иконкой галочки.',
    adjustStep: '12.1 Открывается шаг "4. Adjust profile info".',
    notesStep: '13.1 Открывается шаг "5. Add release notes".',
    confirmStep: '14.1 Открывается шаг "6. Confirm replacement".',
    replacedModal: '15.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '16.1 Модальное окно закрывается.',
    filesCorrections:
      '17.1 В "ECM CALIBRATION FILE" corrections включён, а в "TCM CALIBRATION FILE" выключен.',
  },
};
