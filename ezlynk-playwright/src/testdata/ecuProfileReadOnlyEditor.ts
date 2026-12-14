const CASE_ID = 'AA-900674-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900674-001: Public-профиль открывается в ECU Editor в Read-only режиме
 * без редактирования значений.
 */
export const ECU_PROFILE_READ_ONLY_EDITOR = {
  caseId: CASE_ID,
  title: 'Public-профиль открывается в ECU Editor в Read-only режиме без редактирования значений',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный публичный профиль техника A (общие данные стенда: только чтение). */
  profileName: 'AAT-REAL ECMTCM public',
  openInEditorOption: 'Open in Editor',
  readOnlyText: 'READ-ONLY MODE',
  mapRoot: 'ECM MAPS',
  map: { name: 'Vehicle Speed Limits', parameter: 'Vehicle Speed Limit 1' },
  /** Значение, которое техник пытается ввести в параметр мапы. */
  attemptValue: '99',
  routes: {
    onboarding: '/wp/onboarding',
    ecuProfiles: '/wp/ecuProfile/list/public',
    editor: '/wp/ecueditor/',
  },
  api: {
    mapValue: '/api/ECUMapDataValue/',
    /** Список корня Cal ID с параметрами интерфейса: без них стенд возвращает только папки. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0`,
  },
  apiTimeoutMs: 120000,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  /** Раскрытие узла дерева: одна попытка внутри повторов до editorTimeoutMs. */
  treeNodeTimeoutMs: 30000,
  /** Подгрузка следующей порции строк таблицы при прокрутке. */
  rowsPageTimeoutMs: 10000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    readOnly: '1.1 Профиль открыт в режиме Read-only.',
    noEditing: '2.1 Редактирование значений мап недоступно.',
  },
};
