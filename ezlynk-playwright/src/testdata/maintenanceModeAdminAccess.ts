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

const CASE_ID = 'AA-901212-001';

/** Данные кейса AA-901212-001: доступ администратора к вебу во время "Maintenance mode". */
export const MAINTENANCE_MODE_ADMIN_ACCESS = {
  caseId: CASE_ID,
  title: 'Во время "Maintenance mode" администратор имеет доступ к вебу @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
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
  logInButton: 'Log in',
  enableButton: 'Enable maintenance mode',
  disableButton: 'Disable maintenance mode',
  confirmButton: 'Confirm',
  /** Заголовок экрана технических работ (верхний регистр задаёт CSS). */
  maintenanceHeader: /cloud temporarily unavailable/i,
  routes: {
    portal: '/wp/',
    maintenanceMode: '/wp/administration/maintenanceMode',
    maintenanceScreen: '/account/maintenance',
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
    /** Поведение стенда (решение заказчика 07.12.2026): вторая сессия получает экран работ. */
    secondSession:
      '2.1 Вторая сессия администратора после обновления видит экран "Cloud temporarily unavailable".',
    adminSession:
      '2.1 Сессия администратора, включившая режим, сохраняет доступ к "Maintenance Mode".',
  },
};
