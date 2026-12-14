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

const CASE_ID = 'AA-901323-001';

/** Данные кейса AA-901323-001: прокрутка списка версий ОС на вкладке "OPERATING SYSTEM". */
export const OS_LIST_SCROLL = {
  caseId: CASE_ID,
  title:
    'Прокрутка списка версий ОС на вкладке "OPERATING SYSTEM" показывает каждую запись один раз в неизменном порядке',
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
    /** Вкладка "OPERATING SYSTEM" (подпись "Operating system", заглавные буквы через CSS). */
    os: '/wp/ezlynk-display/versions/firmwares',
  },
  api: {
    /** Список версий ОС вкладки "OPERATING SYSTEM" (бесконечная прокрутка: skip/take). */
    list: '/api/admin/EZLynkDisplay/firmware',
  },
  /** Подпись вкладки кейса (сравнивается без учёта регистра). */
  osTabTitle: 'OPERATING SYSTEM',
  /** Устройство "bengal" в выпадающем списке вкладки "OPERATING SYSTEM". */
  deviceName: 'bengal',
  /** Строка версии ОС и её ячейка с полной версией (fullUpdateVersion). */
  rowSelector: 'app-table-body app-table-body-row',
  versionCellSelector: '.name',
  /**
   * Шаг прокрутки колесом мыши: меньше открытой части окна под липким заголовком таблицы
   * (720 − 270 = 450 px) минус строка (70 px), чтобы каждая строка хотя бы раз была видна целиком.
   */
  scrollStepPx: 100,
  /** Сколько ждать сдвига окна или подгрузки порции после одной прокрутки. */
  scrollWaitMs: 5000,
  /** Сколько прокруток подряд без изменений считать остановкой списка. */
  scrollAttempts: 3,
  /** Предел прокруток до последней записи. */
  maxScrolls: 100,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    eachRecordOnce:
      '1.1 Каждая запись становится доступной один раз без дублирования и изменения порядка.',
  },
};
