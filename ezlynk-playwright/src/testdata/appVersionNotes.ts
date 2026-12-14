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

const CASE_ID = 'AA-901315-001';

/** Данные кейса AA-901315-001: правка заметок версии приложения на вкладке "APPS". */
export const APP_VERSION_NOTES = {
  caseId: CASE_ID,
  title:
    'Отредактированные "Private comments" и "Release notes" версии приложения сохраняются после обновления страницы',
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
  /** Приложение "EZ LYNK ELD" в выпадающем списке вкладки "APPS". */
  applicationName: 'EZ LYNK ELD',
  /** Версия приложения "EZ LYNK ELD" (не текущая), которую правит кейс. */
  version: '1.15.13.478',
  /**
   * Исходное значение обоих полей версии на стенде — на случай, если на старте
   * в полях остались новые значения от прерванного прогона.
   */
  fallbackOriginal: 'ELD-Android_1.15.13-478',
  newPrivateComments: 'AA-901315 private comments',
  newReleaseNotes: 'AA-901315 release notes',
  routes: {
    apps: '/wp/ezlynk-display/versions/apps',
  },
  api: {
    /** Список версий приложения: читается при открытии вкладки и после каждого сохранения. */
    list: '/api/admin/EZLynkDisplay/apps',
    /** Сохранение поля: PUT .../apps/{id}/privatecomments или .../releaseNotes. */
    privateComments: /\/api\/admin\/EZLynkDisplay\/apps\/\d+\/privatecomments$/i,
    releaseNotes: /\/api\/admin\/EZLynkDisplay\/apps\/\d+\/releasenotes$/i,
  },
  loginTimeoutMs: 60000,
  /** Сколько ждать боковую панель после одного клика по строке версии. */
  rowClickTimeoutMs: 5000,
  testTimeoutMs: 240000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    privateCommentsShown:
      '2.1 В поле "Private comments" отображается "AA-901315 private comments".',
    releaseNotesShown: '2.1 В поле "Release notes" отображается "AA-901315 release notes".',
    privateCommentsKept:
      '3.1 После обновления страницы в поле "Private comments" сохранено "AA-901315 private comments".',
    releaseNotesKept:
      '3.1 После обновления страницы в поле "Release notes" сохранено "AA-901315 release notes".',
  },
};
