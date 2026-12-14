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

const CASE_ID = 'AA-900781-001';

/**
 * Данные кейса AA-900781-001: редактирование "Name displayed" на Technician App Information.
 * "Name displayed" — общая настройка учётки TECH_A, поэтому тест помечен @serial, а исходное
 * значение возвращается в Cleanup.
 */
export const TECHNICIAN_APP_INFORMATION_NAME_EDIT = {
  caseId: CASE_ID,
  title: 'Отображаемое имя редактируется и сохраняется @serial',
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
    };
  },
  newName: 'AA-900781 name',
  /** Имя техника A по умолчанию: восстанавливается, если прошлый прогон оставил новое значение. */
  defaultName: 'autotester',
  nameLabel: 'Name displayed',
  overviewTitle: /^\s*Overview\s*$/i,
  editInformationOption: 'Edit information',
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
    dropdownOpened: '1.1 Открывается дропдаун с опцией "Edit information".',
    editPageOpened: '2.1 Открывается страница редактирования.',
  },
};
