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

const CASE_ID = 'AA-900046-001';

/** Cal ID кейса и ECU-профиль техника A в его папке. */
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900046-001: модальное окно "Download your data and delete login" скачивает
 * полный архив данных техника и выборочные архивы ECU-профилей и конфигураций Cal ID.
 */
export const DELETE_LOGIN_DATA_DOWNLOAD = {
  caseId: CASE_ID,
  title:
    'Модальное окно "Download your data and delete login" скачивает полный и выборочные архивы техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Пароль техника A для окна "Download confirmation" читается только из окружения. */
  get password(): string {
    return readRequiredEnv('TECH_A_PASSWORD');
  },
  calId: CAL_ID,
  /** ECU-профиль техника A в папке Cal ID кейса. */
  profileName: 'AAT-REAL ECMTCM 1',
  /** Вход, первая загрузка портала и три архива (каждый формируется до ~2 мин). */
  testTimeoutMs: 900_000,
  pageLoadTimeoutMs: 60_000,
  downloadTimeoutMs: 240_000,
  /** Окно "Download confirmation" появляется не сразу после клика по иконке. */
  confirmationWaitMs: 15_000,
  /** Короткое ожидание элемента, который должен быть уже отрисован в таблице окна. */
  rowElementWaitMs: 10_000,
  routes: { loginInfo: '/wp/loginInfo' },
  texts: {
    loginInfo: 'Login info',
    deleteLogin: 'Delete login',
    modalTitle: 'Download your data and delete login',
    downloadTechnicianData: 'Download technician data',
    confirm: 'Confirm',
    cancel: 'Cancel',
    /** Текст строки ECU-профилей Cal ID в таблице окна. */
    calIdRow: `ECU Profiles (${CAL_ID})`,
  },
  /** Первый этап удаления логина: запроса быть не должно. */
  deleteUserApi: { method: 'POST', pathname: '/api/web-application/operation/delete-user' },
  /** Признаки архивов: расширение и папки внутри. */
  archive: {
    extension: '.zip',
    /** Папка ECU-профилей Cal ID в полном архиве. */
    fullProfilesFolder: `ECU Profiles/${CAL_ID}/`,
    /** Папка конфигураций в полном архиве. */
    fullConfigurationsFolder: 'Configuration files/',
    profileFileExtension: '.bin',
    configurationFileExtension: '.csv',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки (9.2 — из фикстуры). */
  expected: {
    modal: '2.1 Открывается полноэкранное модальное окно "Download your data and delete login".',
    fullDownload: '3.1 Скачивается один архив данных техника.',
    fullContent: '4.1 Архив содержит ECU-профили и конфигурации техника.',
    profilesDownload: '6.1 Скачивается архив ECU-профилей для выбранного Cal ID.',
    profilesContent: '7.1 Архив содержит ECU-профили выбранного Cal ID и не содержит конфигурации.',
    configurationsDownload: '8.1 Скачивается архив конфигураций для выбранного Cal ID.',
    configurationsContent:
      '9.1 Архив содержит конфигурации выбранного Cal ID и не содержит ECU-профили.',
  },
};
