import { createRunName } from './runData.js';

const CASE_ID = 'AA-900415-001';

/** Данные кейса AA-900415-001: шаг "5. Add details" содержит поля профиля и доступные рейт-теги. */
export const ECU_PROFILE_ADD_DETAILS = {
  caseId: CASE_ID,
  title: 'Шаг "Add details" содержит поля профиля и доступные рейт-теги',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля в визарде с меткой прогона; профиль в кейсе не создаётся. */
  get profileName(): string {
    return createRunName('AA-900415 profile');
  },
  stepTitles: {
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
    createAs: '6. Create as',
  },
  /** Заголовки полей шага "5. Add details" (заглавные буквы рисует CSS). */
  fieldTitles: {
    rateTag: 'Choose rate tag',
    publicDescription: 'Public description',
    privateComments: 'Private comments',
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  ecmFileName: 'F1112C67E.bin',
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  api: {
    rates: '/api/ecuProfileRates',
    /** Полный список корня Cal ID: таблица грузит по 15 строк, источник может быть дальше. */
    publicProfiles:
      '/api/ECUProfile/list/public/F_SUPERDUTY_1112_67LCA?owner=3&source=3&take=100&skip=0',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  routes: {
    publicFolder: '/wp/ecuProfile/list/public/F_SUPERDUTY_1112_67LCA',
  },
  /** Скачивание файла на стенде бывает дольше минуты. */
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    rateDropdown: '1.1 Открывается дропдаун со всеми доступными аккаунту рейт-тегами.',
    detailsFields:
      '1.2 На шаге отображаются поля "Choose rate tag", "Public description" и "Private comments".',
    createAsStep: '3.1 Открывается шаг "6. Create as".',
  },
};
