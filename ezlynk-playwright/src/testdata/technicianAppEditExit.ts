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

const CASE_ID = 'AA-900788-001';

/**
 * Данные кейса AA-900788-001: выход со страницы "Edit information" Technician App Information по
 * ссылке "Technician App Information" без сохранения не меняет "Name displayed". Тест ничего не
 * сохраняет, поэтому общая учётка TECH_A не меняется.
 */
export const TECHNICIAN_APP_EDIT_EXIT = {
  caseId: CASE_ID,
  title: 'Выход со страницы редактирования без сохранения не меняет данные',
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
  /** Значение, которое вводится в "Name displayed" на шаге 3 и не сохраняется. */
  newName: 'AA-900788 name',
  overviewTitle: /^\s*Overview\s*$/i,
  nameLabel: 'Name displayed',
  editInformationOption: 'Edit information',
  breadcrumbLink: 'Technician App Information',
  routes: {
    settings: '/wp/settings/technician-app-information',
    settingsEdit: '/wp/settings/technician-app-information/edit',
    onboarding: '/wp/onboarding',
  },
  api: {
    saveSettings: '/api/company/technicianAppInformation',
  },
  loginTimeoutMs: 60000,
  saveTimeoutMs: 30000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownOpened: '1.1 Открывается дропдаун с опцией "Edit information".',
    editPageOpened: '2.1 Открывается страница редактирования.',
    overviewOpened: '4.1 Открывается блок "OVERVIEW".',
    nameUnchanged: '4.1 Открывается блок "OVERVIEW"; "Name displayed" содержит исходное значение.',
  },
};
