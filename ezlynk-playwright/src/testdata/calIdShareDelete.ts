import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900878-001';
const CAL_ID = 'R672350BCA';

/** Метка прогона в именах копий, которые создаёт тест. */
const VARIANT_LABEL = `+${readRunTag()}`;

/** Вкладка раздела "ECU Profiles". */
type FolderKind = 'public' | 'draft';

/**
 * Данные кейса AA-900878-001: "Delete shares" в записи Cal ID R672350BCA отзывает у техника B профиль
 * "AAT-REAL RAM 4MB" и его копии.
 */
export const CAL_ID_SHARE_DELETE = {
  caseId: CASE_ID,
  title:
    'Удаление шары выбранного Cal ID отзывает доступ техника B к профилям этого Cal ID и их копиям',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Стенд сохраняет копию через "Copy" на вкладке DRAFT, поэтому public-копия техника B ' +
          'создаётся через "Copy" и затем "Publish" в корень Cal ID. Имена копий содержат метку прогона.',
      },
      {
        type: 'prep-substitution',
        description:
          'У общего TECH_B остаток uses "AAT-REAL RAM 4MB" на стенде не 6 (46): Cleanup проверяет, что ' +
          'после восстановления шары остаток равен прочитанному до шага 1.',
      },
    ],
  },
  calId: CAL_ID,
  /** Второй Cal ID, расшаренный технику B: удаление шары выбранного Cal ID его не затрагивает. */
  otherCalId: 'F_SUPERDUTY_1112_67LCA',
  /** Расшаренный технику B профиль Cal ID R672350BCA. */
  sharedProfile: { name: 'AAT-REAL RAM 4MB' },
  /**
   * Формат остатка uses профиля у техника B. Кейс приводит "Uses left: 6", но TECH_B общий для кейсов и
   * вариантов, и на стенде остаток другой (46): Cleanup сверяет восстановление прочитанного до шага 1 значения.
   */
  usesLeftPattern: /^Uses left: \d+$/,
  /** Копии расшаренного профиля, которые техник B создаёт в своей сессии. */
  copyNames: {
    public: `AA-900878 public copy ${VARIANT_LABEL}`,
    draft: `AA-900878 draft copy ${VARIANT_LABEL}`,
  },
  /** Пути корневой папки Cal ID R672350BCA техника B. */
  paths: {
    /**
     * Формирует путь корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь страницы.
     */
    buildRoot: (kind: FolderKind): string => `/wp/ecuProfile/list/${kind}/${CAL_ID}`,
    /**
     * Формирует путь вкладки "INFO" профиля корневой папки Cal ID.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (kind: FolderKind, id: number): string =>
      `/wp/ecuProfile/list/${kind}/${CAL_ID}/profile/${id}/info`,
    /**
     * Формирует путь списка корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь запроса.
     */
    buildList: (kind: FolderKind): string => `/api/ECUProfile/list/${kind}/${CAL_ID}`,
  },
  routes: {
    /**
     * Формирует путь списка Cal ID шар техника B.
     * @param companyId — Id компании техника B.
     * @returns Путь страницы.
     */
    buildTechnicianShares: (companyId: number): string => `/wp/sharing/byme/${companyId}`,
  },
  api: {
    /**
     * Формирует путь списка Cal ID шар техника B.
     * @param companyId — Id компании техника B.
     * @returns Путь запроса.
     */
    buildTechnicianShares: (companyId: number): string =>
      `/api/ecuProfileSharing/shareGroups/byme/${companyId}`,
    deleteCalIdShares: '/api/ecuProfileSharing/ecuProfiles',
  },
  deleteSharesModalTitle: /^\s*delete shares\s*$/i,
  /** Ожидание запроса удаления шары после нажатия "Delete". */
  deleteRequestTimeoutMs: 30_000,
  /** Попытки удалить шару, если стенд ответил окном "REQUEST NOT COMPLETED", а шара осталась. */
  deleteAttempts: 3,
  /** Таймаут теста: две сессии, копирование и публикация профилей, восстановление шары. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modal: '1.1 Открывается модальное окно "DELETE SHARES".',
    deleted: '2.1 Шара удалена; запись выбранного Cal ID исчезла из списка техника A.',
    revoked:
      '3.1 Технику B больше недоступны все ECU-профили выбранного Cal ID, расшаренные техником A, и их копии (публичные и черновые).',
  },
};
