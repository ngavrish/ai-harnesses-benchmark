const CASE_ID = 'AA-900521-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900521-001: в визарде замены профиля "Perform file corrections" переключается
 * независимо от ответа "Is this file OEM?".
 */
export const ECU_PROFILE_REPLACE_CORRECTIONS_TOGGLE = {
  caseId: CASE_ID,
  title: '"Perform file corrections" переключается независимо от OEM-значения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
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
  oemAnswers: { yes: /^\s*Yes\s*$/, no: /^\s*No\s*$/ },
  options: { replace: 'Replace profile' },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
  },
  routes: { publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}` },
  api: { passwordSecret: '/api/web-application/operation/secret/password' },
  /** Сколько раз повторять скачивание, если стенд показал "REQUEST NOT COMPLETED". */
  downloadAttempts: 3,
  listTimeoutMs: 60000,
  /** Скачивание и проверка файлов на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ecmOn: '1.1 Переключатель ECM включён, хотя "Is this file OEM?" остаётся равным "Yes".',
    tcmOff: '2.1 Переключатель TCM выключен, хотя "Is this file OEM?" остаётся равным "No".',
    tcmOnAgain: '3.1 Переключатель TCM снова включён.',
  },
};
