/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900349-001';

/** Данные кейса AA-900349-001: скачивание бинарного файла ECU-профиля после подтверждения. */
export const ECU_PROFILE_BINARY_DOWNLOAD = {
  caseId: CASE_ID,
  title: 'Ссылка "Download" скачивает выбранный бинарный файл после подтверждения @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
      testPassword: readRequiredEnv('TEST_PASSWORD'),
    };
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  profileId: 38294,
  profileName: 'AAT-REAL ECM only',
  ecmFileName: 'F1112C67E.bin',
  protectionCode: '900349',
  calibrationBlockTitle: /^\s*ECM calibration file\s*$/i,
  modalTitle: 'Download confirmation',
  passwordLabel: 'Password',
  protectionCodeLabel: 'Download protection code',
  methods: {
    accountPassword: 'Using EZ LYNK account password',
    protectionCode: 'Using download protection code',
  },
  binaryDownloadLabel: 'Binary file download',
  editInformationOption: 'Edit information',
  routes: {
    settings: '/wp/settings/technician-app-information',
    settingsEdit: '/wp/settings/technician-app-information/edit',
    onboarding: '/wp/onboarding',
  },
  api: {
    saveSettings: '/api/company/technicianAppInformation',
    passwordSecret: '/api/web-application/operation/secret/password',
    protectionCodeSecret: '/api/web-application/operation/secret/protection-code',
  },
  loginTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened: '1.1 Открывается модальное окно "Download confirmation".',
    fieldShown:
      '1.2 В модальном окне отображается поле "Password" для настройки account password или "Download protection code" для настройки protection code.',
    downloaded: '3.1 Модальное окно закрывается и начинается скачивание файла F1112C67E.bin.',
    protectionCodeVariant:
      '4.1 Во втором варианте отображается поле "Download protection code", а после подтверждения скачивается файл F1112C67E.bin.',
  },
};
