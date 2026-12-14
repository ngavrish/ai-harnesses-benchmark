import { ECU_PROFILE_SHARE_DELETE } from './ecuProfileShareDelete.w4.js';
import { readRunTag } from './runData.js';

const CASE_ID = 'AA-900884-001';

/** Метка прогона в именах копий, которые создаёт тест. */
const VARIANT_LABEL = `+${readRunTag()}`;

/**
 * Данные кейса AA-900884-001: "Unshare" профиля "AAT-REAL ECMTCM 1" в окне "MY SHARED ECU PROFILES"
 * отзывает у техника B профиль и его копии.
 */
export const PROFILE_UNSHARE_REVOKE = {
  caseId: CASE_ID,
  title: 'Unshare профиля в окне MY SHARED ECU PROFILES отзывает доступ техника B к профилю',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: ECU_PROFILE_SHARE_DELETE.calId,
  /** Расшаренный технику B профиль техника A. */
  sharedProfile: { name: 'AAT-REAL ECMTCM 1' },
  /** Копии расшаренного профиля, которые техник B создаёт в своей сессии. */
  copyNames: {
    public: `AA-900884 public copy ${VARIANT_LABEL}`,
    draft: `AA-900884 draft copy ${VARIANT_LABEL}`,
  },
  api: {
    /** Списки окна "MY SHARED ECU PROFILES" (ALREADY SHARED и AVAILABLE FOR SHARING). */
    modalLists: '/api/ecuProfileSharing/byme/ecuProfiles',
    /** Путь списка Cal ID техника B на странице "ECU Profiles shared by me". */
    calIdsPrefix: '/api/ecuProfileSharing/shareGroups/byme/',
  },
  /** Попытки открыть окно "MY SHARED ECU PROFILES", если стенд ответил "REQUEST NOT COMPLETED". */
  modalOpenAttempts: 3,
  /** Ожидание списков окна или окна "REQUEST NOT COMPLETED". */
  modalListsTimeoutMs: 180_000,
  /** Таймаут теста с учётом копирования и публикации копий техника B. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    unshared: '2.1 Профиль исчез из секции "ALREADY SHARED" техника A.',
    revoked:
      '3.1 Технику B больше недоступны выбранный ECU-профиль и его копии (публичная и черновая).',
  },
};
