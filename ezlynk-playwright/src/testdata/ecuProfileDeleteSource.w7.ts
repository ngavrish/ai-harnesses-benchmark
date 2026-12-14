import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900543-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста: имена копий должны быть уникальны и между повторами одного воркера. */
const repeat = { index: 0 };

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Данные кейса AA-900543-001: техник A удаляет свой public-профиль "AA-900543 source", расшаренный
 * технику B; копия владельца остаётся, у техника B пропадают шара и его копия. Источник и копии —
 * собственные сущности прогона (метка прогона и номер повтора в имени).
 */
export const ECU_PROFILE_DELETE_SOURCE = {
  caseId: CASE_ID,
  title: 'Удаление исходного профиля сохраняет копию владельца и удаляет шару с копией получателя',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Исходный public-профиль создаётся как public-копия "AAT-REAL pub 5" с меткой прогона ' +
          '(Copy → Publish) вместо "+ New" → "Create ECU Profile" с F1112C67E.bin; копии ' +
          '"Copy" без "Open in editor" стенд кладёт в корень Cal ID на вкладке DRAFT.',
      },
    ],
  },
  repeat,
  calId: CAL_ID,
  /** Общий public-профиль техника A — шаблон источника; сам не меняется. */
  templateProfileName: 'AAT-REAL pub 5',
  /**
   * Имя исходного профиля кейса.
   * @returns "AA-900543 source r<N> <метка прогона>".
   */
  get sourceName(): string {
    return createRunName(`AA-900543 source r${repeat.index}`);
  },
  /**
   * Имя копии техника A.
   * @returns "AA-900543 owner copy r<N> <метка прогона>".
   */
  get ownerCopyName(): string {
    return createRunName(`AA-900543 owner copy r${repeat.index}`);
  },
  /**
   * Имя копии техника B.
   * @returns "AA-900543 recipient copy r<N> <метка прогона>".
   */
  get recipientCopyName(): string {
    return createRunName(`AA-900543 recipient copy r${repeat.index}`);
  },
  /**
   * Email техника-получателя B читается только из окружения.
   * @returns Значение TECH_B_EMAIL.
   */
  get recipientEmail(): string {
    return readRequiredEnv('TECH_B_EMAIL');
  },
  rateTag: 'Unrated',
  addUses: '1',
  emailPlaceholder: 'Enter technician email',
  checkedClass: /(^|\s)_checked(\s|$)/,
  menu: {
    copy: 'Copy',
    publish: 'Publish',
    share: 'Share with technician',
    delete: 'Delete',
  },
  buttons: { next: 'Next', ok: 'OK', create: 'Create', publish: 'Publish', share: 'Share' },
  stepTitles: {
    publishFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  deleteModalTitle: /^\s*DELETE 1 ITEM\s*$/i,
  routes: {
    /**
     * Формирует путь корня Cal ID на вкладке PUBLIC или DRAFT с сортировкой по имени по возрастанию:
     * имена кейса "AA-900543 …" стоят в начале списка, перед засеянными "AAT-REAL …".
     * @param kind Вкладка раздела "ECU Profiles".
     * @returns Путь страницы.
     */
    buildSortedRoot: (kind: 'public' | 'draft'): string =>
      `/wp/ecuProfile/list/${kind}/${CAL_ID}?sortBy=name&sortDir=asc`,
    /**
     * Формирует путь вкладки "INFO" профиля.
     * @param kind Вкладка раздела "ECU Profiles".
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (kind: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${kind}/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    /**
     * Формирует путь порции списка корня Cal ID, которую запрашивает таблица приложения.
     * @param kind Вкладка раздела "ECU Profiles".
     * @returns Путь запроса без параметров.
     */
    buildList: (kind: 'public' | 'draft'): string => `/api/ECUProfile/list/${kind}/${CAL_ID}`,
    /**
     * Формирует путь публикации профиля.
     * @param id Идентификатор профиля.
     * @returns Путь запроса.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
    availableCalIds: '/api/ecuProfileSharing/available/calIds',
    availableProfiles: '/api/ecuProfileSharing/available/ecuProfiles',
    uses: '/api/ecuProfileSharing/uses',
    share: '/api/ecuProfileSharing/share',
  },
  /** Ответы копирования, публикации, удаления и списков бывают дольше минуты. */
  apiTimeoutMs: 150_000,
  /** Копирование на стенде бывает дольше двух минут; копия всё равно создаётся. */
  copyTimeoutMs: 300_000,
  /** Сколько ждать исчезновения шары и копии у получателя после удаления источника. */
  recipientSyncMs: 120_000,
  /** Таймаут теста: две сессии, источник с публикацией, две копии, шара, удаление и уборка. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Delete".',
    modal: '2.1 Открывается модальное окно "DELETE 1 ITEM".',
    deleted: '3.1 Модальное окно закрывается, а исходный профиль отсутствует в таблице владельца.',
    ownerCopy: '4.1 Копия, созданная владельцем, по-прежнему отображается в своей папке.',
    recipientShare: '5.1 Расшаренный исходный профиль отсутствует у техника-получателя.',
    recipientCopy:
      '5.2 Копия, созданная техником-получателем из расшаренного профиля, также отсутствует.',
  },
};
