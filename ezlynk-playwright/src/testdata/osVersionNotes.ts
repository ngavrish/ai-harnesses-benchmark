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

const CASE_ID = 'AA-901325-001';

/** Данные кейса AA-901325-001: правка заметок версии ОС на вкладке "OPERATING SYSTEM". */
export const OS_VERSION_NOTES = {
  caseId: CASE_ID,
  title:
    'Отредактированные "Private comments" и "Release notes" версии ОС сохраняются после обновления страницы @serial',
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
  /** Устройство "bengal" в выпадающем списке вкладки "OPERATING SYSTEM". */
  deviceName: 'bengal',
  /**
   * Версия ОС устройства "bengal" ("Full update"), которую правит кейс. Своя для этого варианта:
   * другие варианты харнеса правят другие версии bengal и не пересекаются с этим прогоном.
   */
  version: '1769016575',
  /**
   * Исходное значение обоих полей версии на стенде (метка сборки) — на случай, если на старте
   * в полях остались новые значения от прерванного прогона.
   */
  fallbackOriginal: 'firmware_userdebug_qa_20260122-0108_1769016575_bb3e8',
  newPrivateComments: 'AA-901325 private comments',
  newReleaseNotes: 'AA-901325 release notes',
  routes: {
    os: '/wp/ezlynk-display/versions/firmwares',
  },
  api: {
    /** Список версий ОС: читается при открытии вкладки и после каждого сохранения. */
    list: '/api/admin/EZLynkDisplay/firmware',
    /** Сохранение поля: PUT .../firmware/{id}/privateComments или .../releaseNotes. */
    privateComments: /\/api\/admin\/EZLynkDisplay\/firmware\/\d+\/privatecomments$/i,
    releaseNotes: /\/api\/admin\/EZLynkDisplay\/firmware\/\d+\/releasenotes$/i,
  },
  loginTimeoutMs: 60000,
  /** Сколько ждать боковую панель после одного клика по строке версии. */
  rowClickTimeoutMs: 5000,
  testTimeoutMs: 240000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    privateCommentsShown:
      '2.1 В поле "Private comments" отображается "AA-901325 private comments".',
    releaseNotesShown: '2.1 В поле "Release notes" отображается "AA-901325 release notes".',
    privateCommentsKept:
      '3.1 После обновления страницы в поле "Private comments" сохранено "AA-901325 private comments".',
    releaseNotesKept:
      '3.1 После обновления страницы в поле "Release notes" сохранено "AA-901325 release notes".',
  },
};
