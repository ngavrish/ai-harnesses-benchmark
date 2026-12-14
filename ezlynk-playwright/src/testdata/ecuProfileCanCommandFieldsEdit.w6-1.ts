import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900399-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900399-001: переименование CAN-команды, смена repeat rate, изменение, удаление
 * и добавление описания на странице CAN-команды собственной копии ECU-профиля.
 */
export const ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT = {
  caseId: CASE_ID,
  title:
    'Основные поля CAN-команды сохраняют имя, repeat rate, изменение, удаление и добавление описания',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя копии профиля с меткой прогона: параллельные воркеры и прогоны не пересекаются. */
  get profileName(): string {
    return createRunName('AA-900399 CAN');
  },
  copyOption: 'Copy',
  profileCreatedTitle: 'PROFILE CREATED',
  removeCommandOption: 'Remove CAN command',
  command: {
    name: 'AA-900399 cmd',
    renamed: 'AA-900399 cmd renamed',
    originalDescription: 'AA-900399 original description',
    changedDescription: 'AA-900399 description',
    addedDescription: 'AA-900399 added description',
    lineNumber: 'Line 1',
    arbIdColumn: 'Arb id',
    arbId: '7E0',
    byte1Column: 'byte 1',
    byte1: '01',
  },
  step1Title: '1. Add command',
  step2Title: '2. Add command',
  step3Title: '3. Select repeat rate',
  repeatRateModalTitle: 'CHANGE REPEAT RATE',
  /** Плашка, выбранная при создании команды ("None"); новая — следующая за ней в списке. */
  initialRepeatRate: 'None',
  /** Плашки окна "CHANGE REPEAT RATE" — значения времени между повторами. */
  repeatRatePattern: /^\s*(None|\d+\s*(ms|s))\s*$/,
  /** Задержка app-button между кликами (300 мс) с запасом. */
  buttonClickDelayMs: 400,
  deleteOption: 'Delete',
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12_000,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько раз открывать папку заново, если порция списка оборвалась. */
  folderOpenAttempts: 2,
  /** Сколько ждать загрузки страницы и ответа на действие в UI. */
  appLoadTimeoutMs: 120_000,
  /** Бюджет теста: вход, ленивый список, копия, визард и Cleanup на загруженном стенде. */
  testTimeoutMs: 360_000,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /**
     * Путь вкладки INFO профиля.
     * @param folder Вкладка раздела ECU Profiles.
     * @param id Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildProfileInfo: (folder: 'public' | 'draft', id: number) =>
      `/wp/ecuProfile/list/${folder}/${CAL_ID}/profile/${id}/info`,
  },
  /** Сортировка папки по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
  folderSortQuery: '?sortBy=name&sortDir=desc',
  profileRowIdPattern: /^ecu_profile_id_(\d+)$/,
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    listPattern: /\/api\/ecuprofile\/list\//i,
    canCommands: '/api/ECUProfileCANCommands/',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    nameEditable: '1.1 Поле "COMMAND NAME" становится редактируемым.',
    nameSaved: '3.1 В поле "COMMAND NAME" отображается новое имя.',
    rateModalOpened:
      '4.1 Открывается модальное окно "CHANGE REPEAT RATE" с плашками значений времени между повторами.',
    currentRateChecked: '4.2 В плашке текущего значения отображается иконка галочки.',
    newRateChecked: '5.1 Иконка галочки отображается в выбранной плашке.',
    rateSaved:
      '6.1 Модальное окно закрывается, а поле "REPEAT RATE" отображает выбранное значение.',
    descriptionEditable: '7.1 Поле "DESCRIPTION" становится редактируемым.',
    descriptionChanged:
      '9.1 В поле "DESCRIPTION" отображается новое изменённое описание "AA-900399 description"; текст "AA-900399 original description" не отображается.',
    descriptionRemoved: '12.1 Поле "DESCRIPTION" отображается без текста описания.',
    descriptionEditableAgain: '13.1 Поле "DESCRIPTION" становится редактируемым.',
    descriptionAdded:
      '15.1 В поле "DESCRIPTION" отображается добавленное описание "AA-900399 added description".',
  },
};
