import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900276-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900276-001: плашки "ECM" и "TCM" соответствуют бинарным модулям ECU-профиля. */
export const ECU_PROFILE_MODULE_BADGES = {
  caseId: CASE_ID,
  title: 'Плашки "ECM" и "TCM" соответствуют бинарным модулям ECU-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  ecmOnlyProfileName: 'AAT-REAL ECM only',
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя созданного профиля только с TCM-файлом с меткой прогона и номером повтора. */
  get profileName(): string {
    return `AA-900276 TCM only ${runLabel.suffix}`;
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  tcmFile: {
    name: 'F1112C67T.bin',
    calibrationBlock: /^\s*TCM calibration file\s*$/i,
    uploadBlock: /^\s*TCM binary file\s*$/i,
  },
  oemNo: /^\s*No\s*$/,
  createProfileOption: /^\s*Create ECU Profile\s*$/,
  badges: { ecm: /^\s*ECM\s*$/, tcm: /^\s*TCM\s*$/ },
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    createProfile: '/api/ECUProfile',
    validateTcm: '/api/File/ValidateTcmFile',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Скачивание, проверка файла, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  listTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmOnly: '1.1 Под названием профиля отображается только плашка "ECM".',
    tcmOnly: '2.1 Под названием профиля отображается только плашка "TCM".',
    both: '3.1 Под названием профиля отображаются плашки "ECM" и "TCM".',
  },
};
