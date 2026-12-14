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

const CASE_ID = 'AA-901114-001';

/** Данные кейса AA-901114-001: страница "Supported Vehicles" техника. */
export const SUPPORTED_VEHICLES = {
  caseId: CASE_ID,
  title:
    'Страница "Supported Vehicles" техника показывает список машин с моделью, Cal ID, токенами и вкладками по типам',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return SUPPORTED_VEHICLES.readAccountCredentials('TECH_A');
  },
  /**
   * Читает адрес стенда и учётные данные техника из окружения.
   * @param account — Префикс переменных учётной записи (TECH_A, TECH_B).
   * @returns Адрес стенда, Email и пароль.
   */
  readAccountCredentials(account: 'TECH_A' | 'TECH_B') {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv(`${account}_EMAIL`),
      password: readRequiredEnv(`${account}_PASSWORD`),
    };
  },
  helpMenu: 'Help',
  menuItem: 'Supported Vehicles',
  columns: {
    model: 'Model',
    calId: 'Cal ID',
    tokens: 'Tokens For 1 Lynk',
    /** Столбцы группы "Tokens For 1 Lynk": видимый заголовок и подзаголовок (верхний регистр — CSS). */
    tokenPlans: [
      { title: 'Receive Only', subtitle: 'PERMANENT LYNK' },
      { title: 'Send & Receive', subtitle: '4-WEEK LYNK' },
      { title: 'Send & Receive', subtitle: 'PERMANENT LYNK' },
    ],
  },
  tabs: ['DIESEL VEHICLES', 'GASOLINE VEHICLES', 'OTHER VEHICLES'],
  routes: {
    customers: '/wp/customers',
    supportedVehicles: '/wp/Help/SupportedVehicles',
    onboarding: '/wp/onboarding',
  },
  api: {
    customerList: '/api/Customer/list',
  },
  loginTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    vehicleList: '1.1 Отображается список поддерживаемых машин.',
    modelColumn: '1.2 В таблице есть столбец "Model".',
    calIdColumn: '1.3 В таблице есть столбец "Cal ID".',
    tokenColumns:
      '1.4 Есть группа столбцов "Tokens For 1 Lynk": "Receive Only" (PERMANENT LYNK), "Send & Receive" (4-WEEK LYNK), "Send & Receive" (PERMANENT LYNK).',
    tabPerType: '2.1 Каждому типу машин соответствует отдельная вкладка.',
  },
};
