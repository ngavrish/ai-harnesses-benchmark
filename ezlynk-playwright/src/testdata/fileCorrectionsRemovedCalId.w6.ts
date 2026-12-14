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

const CASE_ID = 'AA-901227-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-901227-001: после загрузки в блок "PERFORM FILE CORRECTIONS PARAMETER" копии файла без
 * Cal ID F_SUPERDUTY_1112_67LCA на странице профиля техника A "AAT-REAL ECMTCM 1" есть опция
 * "Perform file corrections". Файл конфигурации общий для стенда — тест помечен @serial, исходный файл
 * возвращается в Cleanup; профиль техника только читается.
 */
export const FILE_CORRECTIONS_REMOVED_CAL_ID = {
  caseId: CASE_ID,
  title:
    'Для Cal ID, удалённого из конфигурации, в профиле доступна опция "Perform file corrections" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get technicianCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  technicianAccountName: 'TECH_A_EMAIL',
  /** Имя копии файла из кейса; к нему добавляется метка прогона и расширение исходного файла. */
  newFileBaseName: 'AA-901227 corrections',
  calId: CAL_ID,
  /** Записи Cal ID в XML-файле конфигурации вместе с отступом и переводом строки. */
  calIdRecordPattern: new RegExp(
    `[ \\t]*<calID\\b[^>]*>\\s*${CAL_ID}\\s*</calID>[ \\t]*(\\r?\\n)?`,
    'g',
  ),
  /** Признак записи Cal ID в активной конфигурации (проверка готовности к шагу 3, не пункт кейса). */
  calIdPresencePattern: new RegExp(`<calID\\b[^>]*>\\s*${CAL_ID}\\s*</calID>`),
  profileName: 'AAT-REAL ECMTCM 1',
  binariesTabName: /^\s*binaries & configurations\s*$/i,
  calibrationBlocks: ['ECM CALIBRATION FILE', 'TCM CALIBRATION FILE'],
  optionLabel: 'Perform file corrections',
  routes: {
    portal: '/wp/',
    onboarding: '/wp/onboarding',
    /** Корень Cal ID на вкладке PUBLIC. */
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Начало пути страницы профиля; дальше — id профиля и вкладка. */
    calIdProfiles: `/wp/ecuProfile/list/public/${CAL_ID}/profile/`,
  },
  /** Список PUBLIC Cal ID: стенд отдаёт его порциями, строка профиля догружается прокруткой. */
  list: {
    /** Сортировка по имени по возрастанию: "AAT-REAL ECMTCM 1" ближе к началу списка. */
    sortQuery: '?sortBy=name&sortDir=asc',
    /** Запрос порции списка, который отправляет само приложение (из ответа читается countTotal). */
    apiPattern: /\/api\/ecuprofile\/list\//i,
    maxPortions: 20,
    /** Сколько ждать новой порции строк после прокрутки. */
    portionTimeoutMs: 12000,
    scrollAttempts: 3,
    wheelPx: 2000,
    /** Сколько раз открывать список заново, если запрос порции оборвался. */
    openAttempts: 2,
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Пункт Expected results кейса; номер пункта входит в название шагов проверки. */
  expected: {
    option: '3.1 На странице профиля есть опция включения и выключения "Perform file corrections".',
  },
};
