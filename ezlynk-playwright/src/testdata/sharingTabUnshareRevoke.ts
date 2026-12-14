import { PROFILE_UNSHARE_REVOKE } from './profileUnshareRevoke.js';
import { readRunTag } from './runData.js';

const CASE_ID = 'AA-900887-001';

/** Метка прогона в именах копий, которые создаёт тест. */
const VARIANT_LABEL = `+${readRunTag()}`;

/**
 * Данные кейса AA-900887-001: "Unshare" в записи техника B на вкладке "TECH-TO-TECH SHARING" профиля
 * "AAT-REAL ECMTCM 1" и "Stop sharing" отзывают у техника B профиль и его копии.
 */
export const SHARING_TAB_UNSHARE_REVOKE = {
  caseId: CASE_ID,
  title: 'Unshare на вкладке TECH-TO-TECH SHARING отзывает доступ техника B к профилю',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: PROFILE_UNSHARE_REVOKE.calId,
  /** Расшаренный технику B профиль техника A. */
  sharedProfile: PROFILE_UNSHARE_REVOKE.sharedProfile,
  /** Имя техника B в записи вкладки "TECH-TO-TECH SHARING". */
  recipientName: 'AAT-ECU Tech B',
  /** Копии расшаренного профиля, которые техник B создаёт в своей сессии. */
  copyNames: {
    public: `AA-900887 public copy ${VARIANT_LABEL}`,
    draft: `AA-900887 draft copy ${VARIANT_LABEL}`,
  },
  /** Окно подтверждения отмены шары. */
  stopSharingModal: {
    title: /^\s*STOP SHARING ECU PROFILE\s*$/i,
    question: 'Are you sure you want to stop sharing this profile with AAT-ECU Tech B?',
    confirm: /^\s*Stop sharing\s*$/,
  },
  /** Текст активной вкладки "TECH-TO-TECH SHARING (N)"; группа 1 — число записей. */
  sharingTabText: /^\s*TECH-TO-TECH SHARING \((\d+)\)\s*$/i,
  /**
   * Формирует путь вкладки "TECH-TO-TECH SHARING" public-профиля корня Cal ID.
   * @param id — Идентификатор профиля.
   * @returns Путь страницы.
   */
  buildSharingRoute: (id: number): string =>
    `/wp/ecuProfile/list/public/${PROFILE_UNSHARE_REVOKE.calId}/profile/${id}/sharing`,
  /**
   * Формирует путь отмены шары профиля: DELETE /api/ECUProfile/list/<id>/shares?companyId=<B>.
   * @param id — Идентификатор профиля.
   * @returns Путь запроса.
   */
  buildSharesApi: (id: number): string => `/api/ECUProfile/list/${id}/shares`,
  /** Попытки "Stop sharing", если стенд ответил окном "REQUEST NOT COMPLETED". */
  stopSharingAttempts: 3,
  /** Таймаут теста с учётом копирования и публикации копий техника B. */
  testTimeoutMs: PROFILE_UNSHARE_REVOKE.testTimeoutMs,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modal: '1.1 Открывается модальное окно "STOP SHARING ECU PROFILE".',
    unshared: '2.1 Запись техника B исчезла из вкладки "TECH-TO-TECH SHARING" техника A.',
    revoked: PROFILE_UNSHARE_REVOKE.expected.revoked,
  },
};
