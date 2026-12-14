const CASE_ID = 'AA-900697-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900697-001: опция "Release notes" меню профиля ECU Editor доступна,
 * если у профиля есть не-legacy конфигурация любого типа.
 */
export const ECU_EDITOR_RELEASE_NOTES = {
  caseId: CASE_ID,
  title: '"Release notes" доступны, если у профиля есть не-legacy конфигурация',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Draft-профиль техника A (общие данные стенда: только чтение). */
  profileName: 'AAT-REAL AA-900676 copy',
  /** Не-legacy extended-конфигурация ECM профиля кейса. */
  configuration: { name: 'AAT-REAL Extended ECM', type: 'Extended', isLegacy: false },
  releaseNotesOption: 'Release notes',
  releaseNotesTitle: 'Release notes',
  api: {
    profile: '/api/ECUProfile/',
    /** Список DRAFT корня Cal ID с параметрами интерфейса: без них стенд возвращает только папки. */
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`,
  },
  apiTimeoutMs: 120000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    releaseNotes: '2.1 Опция "Release notes" доступна.',
  },
};
