import { createRunName, isRunName } from './runData.js';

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

const CASE_ID = 'AA-900690-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const PROFILE_BASE_NAME = 'AA-900690 draft';

/** Данные кейса AA-900690-001: панель "Profile info" ECU Editor и три скачивания. */
export const ECU_PROFILE_INFO_DOWNLOAD = {
  caseId: CASE_ID,
  title:
    '"Profile info" в ECU Editor показывает "Perform file corrections", блоки ECM/TCM и скачивает файлы',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Пароль подтверждения скачивания ({{TEST_PASSWORD}}) читается только из окружения. */
  get testPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /** Адрес стенда ({{WEB_BASE_URL}}) читается только из окружения. */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /** Логин техника A ({{TECH_A_EMAIL}}) читается только из окружения. */
  get techEmail(): string {
    return readRequiredEnv('TECH_A_EMAIL');
  },
  /** Пароль техника A ({{TECH_A_PASSWORD}}) читается только из окружения. */
  get techPassword(): string {
    return readRequiredEnv('TECH_A_PASSWORD');
  },
  /** Публичный шаблон черновой копии кейса. */
  templateProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя черновой копии кейса с меткой прогона. */
  profileName: createRunName(PROFILE_BASE_NAME),
  /**
   * Проверяет, что профиль — копия кейса, созданная текущим прогоном (для Cleanup).
   * @param name Имя профиля на стенде.
   * @returns true для собственных копий прогона.
   */
  isCaseProfile: (name: string): boolean =>
    name.startsWith(`${PROFILE_BASE_NAME} `) && isRunName(name),
  options: { copy: 'Copy', openInEditor: 'Open in Editor', delete: 'Delete' },
  profileInfoOption: 'Profile info',
  panelTitle: /^\s*ECU Profile info\s*$/i,
  sections: {
    profileName: 'ECU PROFILE NAME',
    ecm: 'ECM CALIBRATION FILE',
    tcm: 'TCM CALIBRATION FILE',
  },
  correctionsLabel: 'Perform file corrections',
  switches: {
    ecm: 'performEcmFileCorrections',
    tcm: 'performTcmFileCorrections',
  },
  modalTitle: /^\s*Download confirmation\s*$/i,
  deleteModalTitle: /^\s*DELETE 1 item\s*$/i,
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    editor: '/wp/ecueditor/',
    onboarding: '/wp/onboarding',
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
    /** Списки корня Cal ID с параметрами интерфейса: без них стенд возвращает только папки. */
    buildList: (folder: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${folder}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`,
  },
  apiTimeoutMs: 60000,
  /** Загрузка страницы и вход: под нагрузкой стенд отвечает дольше минуты. */
  pageTimeoutMs: 180000,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  /** Скачивание начинается примерно через 20 с после "Confirm". */
  downloadTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editMode: '1.1 Профиль открыт в режиме редактирования.',
    menuOpened: '2.1 Открывается меню профиля с опцией "Profile info".',
    panelOpened: '3.1 Открывается панель "ECU PROFILE INFO" профиля.',
    switchesShown: '3.2 Для модулей ECM и TCM доступны переключатели "Perform file corrections".',
    blocksShown:
      '3.3 Отображаются отдельные блоки "ECM CALIBRATION FILE" и "TCM CALIBRATION FILE".',
    profileModal: '4.1 Открывается модальное окно "DOWNLOAD CONFIRMATION".',
    archiveDownloaded: '6.1 Скачивается архив с обоими файлами.',
    ecmModal: '7.1 Открывается модальное окно "DOWNLOAD CONFIRMATION".',
    ecmDownloaded: '9.1 Скачивается файл ECM.',
    tcmModal: '10.1 Открывается модальное окно "DOWNLOAD CONFIRMATION".',
    tcmDownloaded: '12.1 Скачивается файл TCM.',
  },
};
