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

const CASE_ID = 'AA-901309-001';

/** Данные кейса AA-901309-001: подпись "Current version" на вкладке "APPS". */
export const APPS_CURRENT_VERSION = {
  caseId: CASE_ID,
  title: 'Подпись "Current version" на вкладке "APPS" стоит только у последней добавленной версии',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  loginTimeoutMs: 60000,
  routes: {
    portal: '/wp/',
    apps: '/wp/ezlynk-display/versions/apps',
  },
  api: {
    /** Список версий приложения вкладки "APPS" (бесконечная прокрутка: skip/take). */
    list: '/api/admin/EZLynkDisplay/apps',
  },
  /** Приложение "EZ LYNK ELD" в выпадающем списке вкладки "APPS". */
  applicationName: 'EZ LYNK ELD',
  /** Данные кейса: у приложения несколько версий — иначе подпись у одной записи ничего не доказывает. */
  minVersions: 2,
  /** Текст подписи текущей версии в строке списка. */
  currentVersionLabel: 'Current version',
  /** Шаг прокрутки колесом, после которого бесконечная прокрутка подгружает следующую порцию. */
  scrollStepPx: 5000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    labelOnLastAdded:
      '1.1 Подпись "Current version" отображается только у последней добавленной (по времени добавления) записи, у остальных записей её нет.',
  },
};
