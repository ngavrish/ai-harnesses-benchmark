import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900538-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900538-001: замена "Create a new profile" наследует конфигурации исходного профиля. */
export const ECU_PROFILE_REPLACE_INHERIT_CONFIG = {
  caseId: CASE_ID,
  title: 'Текущие конфигурации владельца выбираются по умолчанию и наследуются новым профилем',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя исходного public-профиля (ECM Default + TCM OEM) с меткой прогона. */
  sourceName: createRunName('AA-900538 source'),
  /** Default-конфигурация ECM Cal ID кейса, выбранная у исходного профиля. */
  ecmDefaultConfiguration: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
  defaultBadge: /^\s*Default\s*$/,
  moduleBadges: {
    ecm: /^\s*ECM\s*$/,
    tcm: /^\s*TCM\s*$/,
  },
  noConfiguration: /^\s*No configuration\s*$/,
  options: {
    replace: 'Replace profile',
  },
  addStepTitles: {
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  infoTab: /^\s*info\s*$/i,
  filesTab: /^\s*binaries & configurations\s*$/i,
  profileConfigurationPanel: /^\s*profile configuration\s*$/i,
  configurationKeys: {
    ecm: /^\s*ECM configuration\s*$/,
    tcm: /^\s*TCM configuration\s*$/,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    createProfile: '/api/ECUProfile',
  },
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    configurations:
      '1.1 ECM Default-конфигурация отмечена иконкой галочки, для TCM выбрано "No configuration" из-за OEM-состояния исходного модуля; открывается шаг "4. Adjust profile info".',
    notesStep: '2.1 Открывается шаг "5. Add release notes".',
    confirmStep: '3.1 Открывается шаг "6. Confirm replacement".',
    replacedModal: '4.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '5.1 Модальное окно закрывается.',
    profileConfiguration:
      '6.1 В "PROFILE CONFIGURATION" нового профиля поле ECM содержит исходную Default-конфигурацию, а поле TCM содержит "No configuration".',
  },
};
