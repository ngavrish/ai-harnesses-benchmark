import { createRunName } from './runData.js';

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

const CASE_ID = 'AA-901326-001';

/** Данные кейса AA-901326-001: добавление incremental update к тестовой версии ОС. */
export const OS_INCREMENTAL_UPDATE = {
  caseId: CASE_ID,
  title:
    'Добавление incremental update к версии ОС увеличивает значение поля "Incremental updates" на 1',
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
  /** Устройство в выпадающем списке вкладки "OPERATING SYSTEM". */
  deviceName: 'bengal',
  /**
   * "Private comments" тестовой версии ОС с меткой прогона: по ней Cleanup удаляет только версию,
   * созданную этим прогоном.
   */
  versionComment: createRunName('AA-901326 OS version'),
  /**
   * Диапазон номеров сборки тестовой версии ОС: выше всех версий стенда; номер случайный,
   * чтобы параллельные прогоны и повторы не создавали одинаковые версии.
   */
  buildNumberRange: { min: 1_900_000_000, size: 99_000_000 },
  /** На сколько номер сборки v1 incremental update меньше номера тестовой версии (v2). */
  applyToOffset: 1000,
  routes: {
    os: '/wp/ezlynk-display/versions/firmwares',
  },
  api: {
    /** Список версий ОС: GET при открытии вкладки и после каждого изменения. */
    list: '/api/admin/EZLynkDisplay/firmware',
    /** Разбор загруженного полного комплекта в мастере "Add update". */
    parseArchive: '/api/admin/EZLynkDisplay/firmware/parseArchive',
    /** Разбор файла "Incremental update details file". */
    updateInfo: '/api/admin/EZLynkDisplay/extractUpdateInfo',
    /** Сохранение incremental updates версии: POST .../firmware/{id}/incrementalUpdates. */
    incrementalUpdates: /\/api\/admin\/EZLynkDisplay\/firmware\/\d+\/incrementalUpdates$/i,
    /** Удаление версии: DELETE .../firmware/{id}. */
    item: /\/api\/admin\/EZLynkDisplay\/firmware\/\d+$/i,
  },
  /**
   * Запрос списка для Preconditions и Cleanup: новые версии сверху, порция с запасом,
   * чтобы тестовая версия находилась без прокрутки списка.
   */
  serverListQuery: {
    sortBy: 'releaseDate',
    sortDir: 'desc',
    skip: '0',
    take: '100',
    deviceId: '2',
  },
  labels: {
    contextMenuItem: 'Edit incremental updates',
    addIncrementalUpdate: 'Add incremental update',
    incrementalUpdatesKey: 'Incremental updates',
    /** Значение "Incremental updates", когда у версии нет incremental updates. */
    noIncrementalUpdates: '—',
  },
  /** Заголовки шагов мастера "Add update". */
  wizardSteps: {
    upload: /1\. Add update/i,
    notes: /2\. Add comments and notes/i,
    confirm: /3\. Confirm adding update/i,
  },
  loginTimeoutMs: 60000,
  /** Сколько ждать боковую панель после одного клика по строке версии. */
  rowClickTimeoutMs: 5000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    panelOpened: '1.1 Открывается боковая панель тестовой версии ОС с полем "Incremental updates".',
    updateAdded: '3.1 Incremental update добавлен к тестовой версии ОС.',
    updateSaved: '3.1 Incremental update от сборки v1 сохранён у тестовой версии ОС на сервере.',
    countIncreasedInList:
      '4.1 В столбце "Incremental Updates" списка значение тестовой версии больше исходного ровно на 1.',
  },
};
