import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900675-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Имя копии кейса с меткой прогона: "AA-900675 copy" без метки может быть занято
 * ("Name already exists", уточнение H), у параллельных воркеров и прогонов имя разное.
 */
const PROFILE_NAME = createRunName('AA-900675 copy');

/**
 * Данные кейса AA-900675-001: редактируемая копия из режима Read-only создаётся с выбранным именем профиля.
 */
export const ECU_PROFILE_EDITABLE_COPY = {
  caseId: CASE_ID,
  title: 'Редактируемая копия из режима Read-only создаётся с выбранным именем профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный публичный профиль техника A (общие данные стенда, только чтение). */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  profileName: PROFILE_NAME,
  readOnlyText: 'READ-ONLY MODE',
  modalHost: 'app-ecu-profile-editable-copy-modal',
  /** Текст в DOM — "Create editable copy", верхний регистр задаёт CSS. */
  modalTitle: /^\s*CREATE EDITABLE COPY\s*$/i,
  nameLabel: /^\s*PROFILE NAME\s*$/i,
  createButton: 'Create',
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка по имени по убыванию: засеянные "AAT-REAL …" и копии "AA-…" стоят ближе к началу. */
    folderQuery: '?sortBy=name&sortDir=desc',
    editor: '/wp/ecueditor/',
    notFound: /\/wp\/notFound/,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    /** Порция списка папки, которую запрашивает само приложение. */
    listPortion: /\/api\/ecuprofile\/list\//i,
  },
  /** Префикс test-id строки профиля в таблице папки. */
  profileRowIdPrefix: 'ecu_profile_id_',
  deleteOption: 'Delete',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько ждать новой порции строк после одной прокрутки: три попытки дольше обрыва запроса шлюзом (30 с). */
  listPortionTimeoutMs: 12000,
  /** Сколько раз открывать папку заново, если строки нет (оборванная порция не перезапрашивается). */
  folderOpenAttempts: 3,
  /** Редактор загружает профиль и переходит на копию дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    readOnly: '1.1 Профиль открыт в режиме Read-only.',
    modal: '2.1 Открывается окно "CREATE EDITABLE COPY" с полем "PROFILE NAME".',
    nameValue: '3.1 Поле "PROFILE NAME" содержит "AA-900675 copy".',
    created: '4.1 Копия профиля создаётся с именем "AA-900675 copy".',
    listed: '5.1 Профиль "AA-900675 copy" отображается в списке профилей.',
  },
};
