import { REPARSE_LETS_GO_EDITOR as base } from './reparseLetsGoEditor.w7.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900682-001';
/** Базовое имя своей конфигурации; полное имя получает метку прогона. */
const CONFIGURATION_BASE_NAME = 'AA-900682 config_1';
/** Мапа исходной конфигурации, которую файл замены переименовывает. */
const OLD_MAP_NAME = 'Main quantity EOM0';
/** Имя той же мапы в новой конфигурации (после замены). */
const NEW_MAP_NAME = 'Main quantity EOM0 replace';

/** Вид профиля кейса: public-профиль (шаг 1) или draft-профиль (шаг 2). */
export type CaseProfileKind = 'public' | 'draft';

/**
 * Данные кейса AA-900682-001: после замены администратором default-конфигурации Cal ID R672350BCA дерево мап
 * public- и draft-профиля в ECU Editor соответствует новой конфигурации; мапы public-профиля доступны для
 * просмотра, draft-профиля — для просмотра и редактирования. Подготовка — по схеме AA-900681-001.
 */
export const ADMIN_REPLACE_MAP_TREE = {
  ...base,
  caseId: CASE_ID,
  title: 'Дерево мап соответствует новой конфигурации после замены администратором @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  configurationBaseName: CONFIGURATION_BASE_NAME,
  /** Имя своей default-конфигурации (данные кейса: конфигурация, заменённая администратором). */
  get configurationName(): string {
    return createRunName(CONFIGURATION_BASE_NAME);
  },
  /** Имя исходного CSV своей конфигурации. */
  get originalFileName(): string {
    return `${createRunName(CONFIGURATION_BASE_NAME)}.csv`;
  },
  /** Имя CSV замены. */
  get replaceFileName(): string {
    return `${createRunName(CONFIGURATION_BASE_NAME)} replace.csv`;
  },
  /** Имена профилей кейса по виду. */
  profileNames: {
    /**
     * Имя public-профиля кейса с меткой прогона.
     * @returns Имя профиля.
     */
    get public(): string {
      return createRunName('AA-900682 public');
    },
    /**
     * Имя draft-профиля кейса с меткой прогона.
     * @returns Имя профиля.
     */
    get draft(): string {
      return createRunName('AA-900682 draft');
    },
  },
  /** Имя ECM-файла профилей кейса. */
  get binaryFileName(): string {
    return `${createRunName('AA-900682 ECM')}.bin`;
  },
  /** Строка мапы в CSV: имя мапы — третье поле строки. */
  mapLine: new RegExp(`^(\\d+,0X[0-9A-F]+,)${OLD_MAP_NAME},`, 'm'),
  oldMapName: OLD_MAP_NAME,
  newMapName: NEW_MAP_NAME,
  publicListRoute: `/wp/ecuProfile/list/public/${base.calId}?sortBy=name&sortDir=asc&owner=3&source=3`,
  selectors: {
    ...base.selectors,
    treeName: '.root-catalog .name-fullname',
    /** Имя узла внутри узла дерева (относительный локатор для filter has). */
    nodeName: '.name-fullname',
    treeNode: '.root-catalog .catalog',
    openedMapName: '.map-header-container .map-name',
    dataCells:
      '[id^="sheet-map-cell-"]:not([id^="sheet-map-cell-x-"]):not([id^="sheet-map-cell-y-"])',
    readOnlyCell: '.sheet-map-cell-read-only',
    firstDataCell: '#sheet-map-cell-0-0',
    adjustInput: '#adjustInput',
    publicRadio: 'app-radio[test-id$="_radio_force-publish_true"]',
    draftRadio: 'app-radio[test-id$="_radio_force-publish_false"]',
    /** Показанное всплывающее уведомление стенда в правом верхнем углу и его кнопка закрытия. */
    notificationPopup: 'app-notification-info.showed',
    notificationClose: '.notification__close',
  },
  /** Клик по узлу дерева в занятом редакторе обрабатывается с задержкой. */
  treeClickTimeoutMs: 15000,
  /** Сколько раз проходить мастер создания профиля, если стенд отклонил запрос создания. */
  createAttempts: 2,
  editorTimeoutMs: 120000,
  testTimeoutMs: 1200000,
  /** Названия шагов проверки пунктов Expected results. */
  expected: {
    publicTree: '1.1 Дерево мап public-профиля соответствует новой конфигурации',
    publicView: '1.1 Мапа public-профиля открыта для просмотра (только чтение)',
    draftTree: '2.1 Дерево мап draft-профиля соответствует новой конфигурации',
    draftEdit: '2.1 Мапа draft-профиля открыта для просмотра и редактирования',
  },
};
