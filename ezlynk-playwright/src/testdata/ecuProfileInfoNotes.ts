const CASE_ID = 'AA-900334-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Поле вкладки INFO: суффикс test-id, сегмент адреса PUT сохранения и имя для шагов отчёта. */
export type InfoNotesField = { key: string; api: string; name: string };

/** Данные кейса AA-900334-001: изменения полей INFO public ECU-профиля сохраняются. */
export const ECU_PROFILE_INFO_NOTES = {
  caseId: CASE_ID,
  title:
    'Изменения "PUBLIC DESCRIPTION", "PRIVATE COMMENTS" и "RELEASE NOTES" сохраняются на вкладке "INFO"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  profileName: 'AAT-REAL ECMTCM public',
  /** Поля вкладки INFO: суффикс test-id "_ecuProfile_<key>" и сегмент PUT /api/ECUProfile/<id>/<api>. */
  fields: {
    publicDescription: { key: 'description', api: 'Description', name: 'PUBLIC_DESCRIPTION' },
    privateComments: { key: 'addInfo', api: 'AddInfo', name: 'PRIVATE_COMMENTS' },
    releaseNotes: { key: 'releaseNotes', api: 'ReleaseNotes', name: 'RELEASE_NOTES' },
  } satisfies Record<string, InfoNotesField>,
  /** Значения шагов 1, 3 и 5. */
  values: {
    publicDescription: 'AA-900334-public',
    privateComments: 'AA-900334-private',
    releaseNotes: 'AA-900334-release',
  },
  /** Пустое поле показывает подсказку с классом placeholder. */
  placeholderClass: 'placeholder',
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    listQuery: '?sortBy=name&sortDir=asc&skip=0&take=100&owner=3&source=3',
    profile: '/api/ECUProfile/',
  },
  /** Загрузка INFO и ответы PUT на стенде бывают дольше минуты. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    publicDescription: '2.1 В "PUBLIC DESCRIPTION" отображается "AA-900334-public".',
    privateComments: '4.1 В "PRIVATE COMMENTS" отображается "AA-900334-private".',
    releaseNotes: '6.1 В "RELEASE NOTES" отображается "AA-900334-release".',
  },
};
