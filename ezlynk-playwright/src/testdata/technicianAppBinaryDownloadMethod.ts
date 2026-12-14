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

const CASE_ID = 'AA-900790-001';

/** Способ подтверждения скачивания бинарных файлов. */
export type BinaryDownloadMethod = 'accountPassword' | 'protectionCode';

/** Учётная запись техника: префикс переменных окружения TECH_A_* / TECH_B_*. */
export type TechnicianAccount = 'TECH_A' | 'TECH_B';

/**
 * Данные кейса AA-900790-001: значение "Binary file download" на Technician App Information
 * у техника A (пароль EZ LYNK) и техника B (код защиты скачивания).
 * Способ техника B — общая настройка учётки TECH_B, поэтому тест помечен @serial,
 * а исходный способ возвращается в Cleanup.
 */
export const TECHNICIAN_APP_BINARY_DOWNLOAD_METHOD = {
  caseId: CASE_ID,
  title: 'Binary file download показывает выбранный способ защиты скачивания @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Возвращает адрес стенда и учётные данные техника только из окружения.
   * @param account — Префикс переменных окружения техника.
   * @returns Адрес стенда, email и пароль.
   */
  readCredentials(account: TechnicianAccount) {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv(`${account}_EMAIL`),
      password: readRequiredEnv(`${account}_PASSWORD`),
    };
  },
  /** Код защиты скачивания, который Preconditions задают технику B. */
  protectionCode: '900790',
  binaryDownloadLabel: 'Binary file download',
  overviewTitle: /^\s*Overview\s*$/i,
  editInformationOption: 'Edit information',
  methods: {
    accountPassword: 'Using EZ LYNK account password',
    protectionCode: 'Using download protection code',
  } satisfies Record<BinaryDownloadMethod, string>,
  routes: {
    settings: '/wp/settings/technician-app-information',
    settingsEdit: '/wp/settings/technician-app-information/edit',
    onboarding: '/wp/onboarding',
  },
  api: {
    saveSettings: '/api/company/technicianAppInformation',
  },
  loginTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    accountPasswordShown:
      '1.1 В "Binary file download" отображается "Using EZ LYNK account password".',
    protectionCodeShown:
      '2.1 В "Binary file download" отображается способ с кодом защиты скачивания.',
  },
};
