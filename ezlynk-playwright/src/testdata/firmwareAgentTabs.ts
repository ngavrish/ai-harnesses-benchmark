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

const CASE_ID = 'AA-901154-001';

/** Данные кейса AA-901154-001: вкладки "AUTO AGENT 1" / "AUTO AGENT 2" раздела "Firmware Versions". */
export const FIRMWARE_AGENT_TABS = {
  caseId: CASE_ID,
  title: 'Выбор вкладки переключает Firmware Versions между Auto Agent 1 и Auto Agent 2',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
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
  /**
   * Вкладки шагов кейса: имя вкладки, как оно показано на экране (CSS переводит подпись
   * в верхний регистр), и номер устройства (hardwareVersion).
   */
  tabs: {
    agent1: { name: 'AUTO AGENT 1', hardwareVersion: 1 },
    agent2: { name: 'AUTO AGENT 2', hardwareVersion: 2 },
  },
  texts: { logIn: 'Log in' },
  routes: {
    /** Раздел "Firmware Versions"; номер вкладки — последний сегмент пути. */
    firmware: '/wp/firmware/history/version/',
  },
  api: {
    /** Список прошивок вкладки: /api/admin/Firmware/list/{hardwareVersion}. */
    list: '/api/admin/Firmware/list/',
  },
  loginTimeoutMs: 60_000,
  testTimeoutMs: 180_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    agent1: '1.1 Выбрана вкладка "AUTO AGENT 1", отображается её список прошивок.',
    agent2: '2.1 Выбрана вкладка "AUTO AGENT 2", отображается её список прошивок.',
  },
};
