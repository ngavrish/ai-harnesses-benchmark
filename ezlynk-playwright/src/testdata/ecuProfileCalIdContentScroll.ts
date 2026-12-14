const CASE_ID = 'AA-900275-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900275-001: прокрутка таблицы профилей и папок внутри Cal ID F_SUPERDUTY_1112_67LCA. */
export const ECU_PROFILE_CAL_ID_CONTENT_SCROLL = {
  caseId: CASE_ID,
  title: 'Таблица профилей и папок внутри Cal ID прокручивается по вертикали',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Стартовая страница кейса: папка Cal ID на вкладке PUBLIC раздела "ECU Profiles". */
  route: `/wp/ecuProfile/list/public/${CAL_ID}`,
  /** Список содержимого Cal ID (без folderId — корень Cal ID): порции по 15 записей. */
  listApi: `/api/ECUProfile/list/public/${CAL_ID}`,
  /** Сортировка и фильтры страницы по умолчанию — для независимого чтения списка. */
  listQuery: 'sortBy=name&sortDir=asc&owner=3&source=3',
  /**
   * Сколько первых записей читается до прокрутки, чтобы заметить изменение списка чужими прогонами:
   * минимальное число отрисованных строк (3 порции по 15) и следующая запись. Чтение всего списка
   * на стенде дольше минуты.
   */
  stabilityTake: 46,
  /** Прокрутка останавливается не раньше, чем таблица получит столько порций (2 догрузки). */
  minPortions: 3,
  /** Сдвиг колесом мыши за поворот, px: 4 строки по 70 px при видимой области ~490 px. */
  wheelStepPx: 280,
  /** Предел поворотов колеса за одну попытку. */
  maxWheelTurns: 120,
  /** Сколько раз открывать страницу заново, если список изменился во время прокрутки. */
  maxAttempts: 3,
  /** Догрузка порции и чтение всего списка на стенде занимают десятки секунд. */
  listTimeoutMs: 90000,
  testTimeoutMs: 900000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    nextRowsShown:
      '1.1 В видимой области появляются следующие ECU-профили и папки без потери, дублирования или изменения порядка записей.',
  },
};
