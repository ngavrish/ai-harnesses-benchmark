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

const CASE_ID = 'AA-901215-001';

/** Данные кейса AA-901215-001: параметры шаринга из запроса и из скачанного файла конфигурации. */
export const VEHICLE_SHARING_PARAMS = {
  caseId: CASE_ID,
  title: 'Параметры шаринга из запроса соответствуют скачанному файлу конфигурации для Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /**
   * Мобильная сессия для запроса параметров: учётка администратора в мобильные приложения
   * не входит (405), поэтому запрос выполняется техником A.
   */
  get mobileCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  menuGroup: 'Vehicle Configuration',
  menuItem: 'Vehicle Sharing Configuration',
  pageTitle: 'Vehicle Sharing Details',
  /** Версия мобильного протокола, на которую стенд отвечает списком параметров (остальные — wrong_protocol). */
  mobileApiVersion: '1.9',
  routes: {
    portal: '/wp/',
    vehicleParameters: '/wp/administration/vehicleParameters',
  },
  api: {
    token: '/token',
    parameters: '/api/mobile/vehicle/parameters',
    currentFile: '/api/admin/vehicle/parameters/file',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    paramsMatch:
      '2.1 Параметры, полученные в запросе, совпадают с параметрами для Cal ID F_SUPERDUTY_1112_67LCA в скачанном файле конфигурации.',
  },
};
