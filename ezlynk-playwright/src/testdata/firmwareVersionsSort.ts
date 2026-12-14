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

const CASE_ID = 'AA-901159-001';

/** Столбец списка прошивок: подпись заголовка и ключ sortBy в адресе и запросе списка. */
export type FirmwareSortColumn = { name: string; sortBy: string };

/** Данные кейса AA-901159-001: сортировка списка "Firmware Versions" по столбцам. */
export const FIRMWARE_VERSIONS_SORT = {
  caseId: CASE_ID,
  title: 'Прошивки сортируются по "Version", "Date Created", "Firmware Type" и "Status"',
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
  /** Столбцы шагов 1–4 в порядке кейса. */
  columns: {
    version: { name: 'Version', sortBy: 'versionNumber' },
    dateCreated: { name: 'Date Created', sortBy: 'creationTime' },
    firmwareType: { name: 'Firmware Type', sortBy: 'type' },
    status: { name: 'Status', sortBy: 'status' },
  } satisfies Record<string, FirmwareSortColumn>,
  /** Порядок типов прошивки при сортировке по возрастанию. */
  typeOrder: ['Public', 'Restricted'],
  /** Подпись кнопки заблокированной прошивки в столбце "Status". */
  unlockText: 'Unlock',
  api: {
    /** Список прошивок вкладки: /api/admin/Firmware/list/{hardwareVersion}. */
    list: '/api/admin/Firmware/list/',
  },
  /** Сколько раз Cleanup нажимает заголовок, чтобы вернуть исходную сортировку. */
  maxRestoreClicks: 3,
  scrollStepPx: 3000,
  loginTimeoutMs: 60_000,
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    version: '1.1 Прошивки упорядочены по "Version" в выбранном направлении.',
    dateCreated: '2.1 Прошивки упорядочены по "Date Created" в выбранном направлении.',
    firmwareType: '3.1 Прошивки упорядочены по "Firmware Type" в выбранном направлении.',
    status: '4.1 Прошивки упорядочены по "Status" в выбранном направлении.',
  },
};
