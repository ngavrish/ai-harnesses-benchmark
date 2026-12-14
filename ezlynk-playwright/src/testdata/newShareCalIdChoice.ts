import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900852-001';

/**
 * Читает Email техника B ({{TECH_B_EMAIL}}) из окружения.
 * @returns Адрес техника B.
 */
function readTechnicianBEmail(): string {
  const value = process.env.TECH_B_EMAIL;
  if (!value) throw new Error('Не задана переменная окружения TECH_B_EMAIL');
  return value;
}

/** Вкладка раздела "ECU Profiles". */
export type ProfileListKind = 'public' | 'draft';

/** Данные кейса AA-900852-001: в визарде "NEW SHARE" можно выбрать каждый Cal ID с профилем для шаринга. */
export const NEW_SHARE_CAL_ID_CHOICE = {
  caseId: CASE_ID,
  title: 'В визарде "NEW SHARE" можно выбрать любой Cal ID с доступным для шаринга профилем',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Стенд показывает Cal ID в визарде, только если у него есть public-профиль, ещё не ' +
          'расшаренный технику B. Если Cal ID кейса нет в available/calIds, подготовка создаёт ' +
          'public-копию "AA-900852 <Cal ID> <метка прогона>" (3dot Copy → DRAFT → Publish), Cleanup её удаляет.',
      },
    ],
  },
  /**
   * Cal ID кейса и public-профиль техника A, копия которого делает Cal ID доступным для шаринга.
   * Для F_SUPERDUTY_1112_67LCA берётся "AAT-REAL pub 5" (данные карт "AAT-REAL ECMTCM 1" повреждены).
   */
  calIds: [
    { calId: 'F_SUPERDUTY_1112_67LCA', baseProfile: 'AAT-REAL pub 5' },
    { calId: 'R672350BCA', baseProfile: 'AAT-REAL RAM 4MB' },
  ],
  /**
   * Формирует имя public-копии кейса для Cal ID с меткой прогона.
   * @param calId — Cal ID копии.
   * @returns Имя копии.
   */
  buildCopyName: (calId: string): string => `AA-900852 ${calId} ${readRunTag()}`,
  /** Общее начало имён копий кейса всех вариантов. */
  copyNamePrefix: 'AA-900852 ',
  /** Заголовки окна результата копирования: успех или долгий ответ, при котором копия всё равно создаётся. */
  copyResultTitle: /^\s*(PROFILE CREATED|REQUEST NOT COMPLETED)\s*$/i,
  readTechnicianBEmail,
  newShareButtonText: 'New share',
  /** Заголовок визарда. */
  wizardTitle: 'NEW SHARE',
  /** Активный шаг визарда после открытия. */
  chooseTechnicianStep: '1. CHOOSE TECHNICIAN',
  /** Placeholder поля Email техника на шаге 1. */
  emailPlaceholder: 'Enter technician email',
  nextText: 'Next',
  cancelText: 'Cancel',
  /** Заголовок окна подтверждения закрытия визарда (Cleanup). */
  cancelSharingTitle: 'CANCEL SHARING',
  confirmYesText: 'Yes',
  /** Активный шаг визарда после "Next" на шаге 1. */
  chooseCalIdStep: '2. CHOOSE CAL ID',
  /** Класс выбранной строки Cal ID. */
  selectedRowClass: /(^|\s)wizard-row_selected(\s|$)/,
  /** Класс строки Cal ID без выделения. */
  notSelectedRowClass: /^(?!.*(^|\s)wizard-row_selected(\s|$)).*$/,
  menu: { copy: 'Copy', publish: 'Publish', delete: 'Delete' },
  createText: 'Create',
  okText: 'OK',
  deleteText: 'Delete',
  publishNextText: 'Next',
  publishText: 'Publish',
  publishConfirmStepTitle: /^\s*2\. Confirm publishing\s*$/i,
  deleteItemModalTitle: /^\s*delete 1 item\s*$/i,
  routes: {
    sharedByMe: '/wp/sharing/byme',
    /**
     * Формирует путь корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @param calId — Cal ID.
     * @returns Путь страницы.
     */
    buildRoot: (kind: ProfileListKind, calId: string): string =>
      `/wp/ecuProfile/list/${kind}/${calId}`,
    /**
     * Формирует путь вкладки "INFO" профиля корневой папки Cal ID.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @param calId — Cal ID.
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (kind: ProfileListKind, calId: string, id: number): string =>
      `/wp/ecuProfile/list/${kind}/${calId}/profile/${id}/info`,
  },
  api: {
    /** Подсказки Email техника, которые стенд запрашивает при вводе в поле шага 1. */
    technicianEmails: '/api/ecuProfileSharing/shareGroups/byme/technicianEmails',
    sharedByMe: '/api/ecuProfileSharing/shareGroups/byme',
    companyId: '/api/Company/Id',
    availableCalIds: '/api/ecuProfileSharing/available/calIds',
    copyName: '/api/ECUProfile/CopyName',
    /** Окончание пути публикации: POST /api/ECUProfile/<id>/Publish. */
    publishSuffix: '/Publish',
    deleteProfile: '/api/ecuProfileItems/delete',
    /** Параметры списка папки, как у UI: без них стенд возвращает только папки (profiles: []). */
    listQuery: {
      sortBy: 'name',
      sortDir: 'asc',
      owner: '3',
      source: '3',
      take: '200',
      skip: '0',
    },
    /**
     * Формирует путь списка корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @param calId — Cal ID.
     * @returns Путь запроса.
     */
    buildList: (kind: ProfileListKind, calId: string): string =>
      `/api/ECUProfile/list/${kind}/${calId}`,
  },
  loadTimeoutMs: 60_000,
  /** Копирование профиля на стенде бывает дольше тайм-аута приложения ("REQUEST NOT COMPLETED"). */
  copyTimeoutMs: 180_000,
  copyPollIntervalsMs: [3_000, 5_000, 10_000],
  operationTimeoutMs: 120_000,
  /** Таймаут теста с учётом копирования и публикации копий для обоих Cal ID и их удаления. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened: '1.1 Открывается визард "NEW SHARE" на шаге "1. CHOOSE TECHNICIAN".',
    calIdSelectable:
      '4.1 Можно выбрать каждый Cal ID, для которого есть профиль, доступный для шаринга, — F_SUPERDUTY_1112_67LCA и R672350BCA.',
  },
};
