const CASE_ID = 'AA-900275-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Читает обязательную переменную окружения.
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900275-001: прокрутка таблицы профилей и папок внутри Cal ID F_SUPERDUTY_1112_67LCA. */
export const ECU_PROFILE_CAL_ID_CONTENT_SCROLL = {
  caseId: CASE_ID,
  title: 'Таблица профилей и папок внутри Cal ID прокручивается по вертикали',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  calId: CAL_ID,
  routes: {
    /** Выбор портала после входа. */
    onboarding: '/wp/onboarding',
  },
  /** Стартовая страница кейса: папка Cal ID на вкладке PUBLIC раздела "ECU Profiles". */
  route: `/wp/ecuProfile/list/public/${CAL_ID}`,
  /** Запрос порции содержимого Cal ID, который отправляет таблица (без folderId — корень Cal ID). */
  listApi: `/api/ECUProfile/list/public/${CAL_ID}`,
  /** Прокрутка останавливается не раньше, чем таблица получит столько порций (2 догрузки). */
  minPortions: 3,
  /** Сдвиг колесом мыши за поворот, px: 4 строки по 70 px при видимой области ~490 px. */
  wheelStepPx: 280,
  /** Предел поворотов колеса за одну попытку. */
  maxWheelTurns: 120,
  /** Сколько раз открывать страницу заново, если список изменился во время прокрутки. */
  maxAttempts: 3,
  /** Догрузка порции на стенде занимает десятки секунд. */
  listTimeoutMs: 90000,
  loginTimeoutMs: 60000,
  testTimeoutMs: 900000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    nextRowsShown:
      '1.1 В видимой области появляются следующие ECU-профили и папки без потери, дублирования или изменения порядка записей.',
  },
};
