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

const CASE_ID = 'AA-901208-001';

/** Данные кейса AA-901208-001: техник без разрешения во время "Maintenance mode". */
export const MAINTENANCE_MODE_ACCESS = {
  caseId: CASE_ID,
  title: 'Во время "Maintenance mode" техник без разрешения не получает доступ к сайту',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  enableButton: 'Enable maintenance mode',
  disableButton: 'Disable maintenance mode',
  confirmButton: 'Confirm',
  /** Заголовок экрана техника во время технических работ (верхний регистр задаёт CSS). */
  maintenanceHeader: /cloud temporarily unavailable/i,
  routes: {
    maintenanceMode: '/wp/administration/maintenanceMode',
    customers: '/wp/customers',
    technicianMaintenance: '/account/maintenance',
  },
  api: {
    state: '/api/admin/maintenanceMode',
    toggle: '/api/admin/maintenanceMode/Change',
  },
  /** Сколько ждать, пока режим, включённый чужим прогоном, выключится сам. */
  foreignModeWaitMs: 120000,
  loginTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noAccess: '2.1 Техник без разрешения не имеет доступа к сайту во время "Maintenance mode".',
  },
};
