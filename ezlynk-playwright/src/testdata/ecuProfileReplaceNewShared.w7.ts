import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900532-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста; задаётся фикстурой перед подготовкой и входит в имена сущностей. */
const repeat = { index: 0 };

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

/**
 * Данные кейса AA-900532-001: замена расшаренного технику B профиля на вновь созданный оставляет
 * исходный профиль в папке владельца и убирает его у получателя.
 */
export const ECU_PROFILE_REPLACE_NEW_SHARED = {
  caseId: CASE_ID,
  title:
    'При замене на вновь созданный профиль исходный профиль остаётся на месте у владельца и исчезает у получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'BIN-файлов кейса на стенде нет: исходный профиль — public-копия "AAT-REAL ECMTCM public", ' +
          'перемещённая в папку кейса; в визард замены загружается ECM-файл F1112C67E.bin, ' +
          'скачанный с "AAT-REAL ECMTCM 1".',
      },
    ],
  },
  repeat,
  calId: CAL_ID,
  templateProfileName: 'AAT-REAL ECMTCM public',
  recipientCompanyName: 'AAT-ECU Tech B',
  /**
   * Адрес стенда, email и пароль техника-получателя B читаются только из окружения.
   * @returns Данные входа техника B.
   */
  get recipientCredentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  /**
   * Имя папки кейса в корне Cal ID.
   * @returns "AA-900532 folder r<N> <метка прогона>".
   */
  get folderName(): string {
    return createRunName(`AA-900532 folder r${repeat.index}`);
  },
  /**
   * Имя исходного профиля в папке кейса.
   * @returns "AA-900532 source r<N> <метка прогона>".
   */
  get sourceName(): string {
    return createRunName(`AA-900532 source r${repeat.index}`);
  },
  rateTag: 'Unrated',
  addUses: '2',
  emailPlaceholder: 'Enter technician email',
  menu: {
    replace: 'Replace profile',
    share: 'Share with technician',
    move: 'Move',
    copy: 'Copy',
    publish: 'Publish',
    delete: 'Delete',
  },
  folders: {
    createOption: 'Create folder',
    createModalTitle: /^\s*create folder\s*$/i,
    namePlaceholder: 'Folder name',
    createButton: 'Create',
    moveModalTitle: /move \d+ items? to/i,
    moveButton: 'Move',
  },
  deleteModalTitle: /^\s*delete 1 item\s*$/i,
  buttons: { next: 'Next', confirm: 'Confirm', ok: 'OK', create: 'Create', publish: 'Publish' },
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    info: /^\s*3\. Adjust profile info\s*$/i,
    notes: /^\s*4\. Add release notes\s*$/i,
    confirm: /^\s*5\. Confirm replacement\s*$/i,
    publishFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  checkedClass: /(^|\s)_checked(\s|$)/,
  sharingTab: /^\s*TECH-TO-TECH SHARING \((\d+)\)\s*$/i,
  stopSharing: {
    unshareLink: 'Unshare',
    modalTitle: /^\s*STOP SHARING ECU PROFILE\s*$/i,
    button: 'Stop sharing',
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    onboarding: '/wp/onboarding',
    /** Имена кейса "AA-900532 …" при сортировке по имени по возрастанию стоят в начале списка. */
    ascSort: '?sortBy=name&sortDir=asc',
    /**
     * Формирует путь вкладки профиля.
     * @param folder Вкладка раздела ECU Profiles: public или draft.
     * @param id Идентификатор профиля.
     * @param tab Вкладка профиля.
     * @returns Путь вкладки.
     */
    buildProfileTab: (folder: 'public' | 'draft', id: number, tab: 'info' | 'sharing'): string =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/${tab}`,
    /** Путь вложенной папки Cal ID. */
    folderPattern: new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}/folder/(\\d+)`),
  },
  api: {
    /**
     * Формирует путь замены профиля на вновь созданный.
     * @param sourceId Идентификатор исходного профиля.
     * @returns Путь запроса.
     */
    buildReplacement: (sourceId: number): string => `/api/ECUProfile/${sourceId}/Replacement/New`,
    /**
     * Формирует путь публикации профиля.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    /**
     * Формирует путь перемещения профиля в папку (дальше идёт id папки).
     * @param id Идентификатор профиля.
     * @returns Начало пути запроса.
     */
    buildMoveToFolder: (id: number): string => `/api/ECUProfile/${id}/moveToFolder/`,
    /**
     * Формирует путь списка шар профиля.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildShares: (id: number): string => `/api/ECUProfile/list/${id}/shares`,
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    createFolder: '/api/ecuProfileFolder',
    deleteItems: '/api/ecuProfileItems/delete',
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
    availableCalIds: '/api/ecuProfileSharing/available/calIds',
    availableProfiles: '/api/ecuProfileSharing/available/ecuProfiles',
    uses: '/api/ecuProfileSharing/uses',
    share: '/api/ecuProfileSharing/share',
  },
  /** Задержка app-button: более раннее повторное нажатие стенд игнорирует. */
  buttonClickDelayMs: 400,
  loginTimeoutMs: 60_000,
  /** Ожидание шары в корне Cal ID техника B: шары появляются с задержкой. */
  recipientWaitMs: 180_000,
  /** Ответы стенда на копирование, публикацию, замену и списки бывают дольше минуты. */
  slowResponseTimeoutMs: 120_000,
  /** Таймаут теста: две сессии, профиль с публикацией, папка, шара, файл, замена и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    replaced: '1.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '2.1 Модальное окно закрывается.',
    ownerFolder:
      '3.1 Исходный профиль по-прежнему отображается в той же вложенной папке владельца.',
    recipientRemoved: '4.1 Исходный расшаренный профиль отсутствует у техника-получателя.',
  },
};
