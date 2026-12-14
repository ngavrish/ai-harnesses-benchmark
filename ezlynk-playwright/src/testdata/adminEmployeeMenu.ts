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

const CASE_ID = 'AA-901353-001';

/** Данные кейса AA-901353-001: разделы главного меню эмплои администратора с доступом "Full". */
export const ADMIN_EMPLOYEE_MENU = {
  caseId: CASE_ID,
  title:
    'В меню эмплои администратора есть Firmware Versions, Recovery Requests, Support Logs и User Information',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные эмплои администратора и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('SUPPORT_EMAIL'),
      password: readRequiredEnv('SUPPORT_PASSWORD'),
    };
  },
  /** Имя переменной логина — для названия шага входа. */
  accountEnvName: 'SUPPORT_EMAIL',
  /** Стартовая страница после входа — раздел "Firmware Versions". */
  startPath: '/wp/firmware',
  loginTimeoutMs: 60000,
  /** Разделы главного меню и тексты пунктов 1.1, 1.2, 1.3. */
  menuSections: [
    {
      name: 'Firmware Versions',
      expected: '1.1 В меню есть раздел "Firmware Versions".',
    },
    {
      name: 'Recovery Requests',
      expected: '1.2 В меню есть раздел "Recovery Requests".',
    },
    {
      name: 'Support Logs',
      expected: '1.3 В меню есть раздел "Support Logs".',
    },
  ],
  /** Группа меню шага 2. */
  settingsGroup: 'Settings',
  /** Пункт группы "Settings" — пункт 2.1. */
  settingsItem: 'User Information',
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 В группе "Settings" есть пункт "User Information".',
};
