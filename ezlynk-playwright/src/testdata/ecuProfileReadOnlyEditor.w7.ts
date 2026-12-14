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
    /** Папка Cal ID на вкладке PUBLIC. */
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** Сортировка по имени по убыванию: "AAT-REAL …" стоят сразу за папками, а не в конце списка. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  api: {
    /** Запросы изменения значений мап, которые отправило бы само приложение редактора. */
    mapValue: '/api/ECUMapDataValue/',
  },
  apiTimeoutMs: 120000,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  /** Раскрытие узла дерева: одна попытка внутри повторов до editorTimeoutMs. */
  treeNodeTimeoutMs: 30000,
  /** Подгрузка следующей порции строк таблицы при прокрутке (прежняя база кейсов редактора). */
  rowsPageTimeoutMs: 10000,
  /** Сколько ждать новой порции строк таблицы после прокрутки. */
  rowPortionTimeoutMs: 12000,
  /** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
  rowScrollAttempts: 3,
  /** Сколько порций таблицы догружать в поисках строки. */
  maxListPortions: 15,
  /** Сколько раз открывать папку заново, если порция оборвалась и строки нет. */
  folderOpenAttempts: 2,
  /** Прокрутка колёсиком над последней строкой таблицы. */
  wheelPx: 2000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    readOnly: '1.1 Профиль открыт в режиме Read-only.',
    noEditing: '2.1 Редактирование значений мап недоступно.',
  },
};
