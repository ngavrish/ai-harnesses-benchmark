import { createRunName } from './runData.js';

const CASE_ID = 'AA-900527-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';
const LIST_QUERY = 'sortBy=name&sortDir=asc&owner=3&source=3&skip=0&take=500';

/** Номер повтора теста; задаётся фикстурой перед подготовкой. */
const repeat = { index: 0 };

/**
 * Читает обязательную переменную окружения.
 * @param name Имя переменной.
 * @returns Значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Данные кейса AA-900527-001: шаг "4. Adjust profile info" визарда замены новым профилем. */
export const ECU_PROFILE_REPLACE_ADJUST_INFO = {
  caseId: CASE_ID,
  title: '"Adjust profile info" валидирует имя и сохраняет описания и Release notes',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  repeat,
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Имя исходного профиля с меткой прогона и номером повтора. */
  get sourceName(): string {
    return createRunName(`AA-900527 source r${repeat.index}`);
  },
  /** Уникальное имя нового профиля ("AA-900527 profile" из кейса с меткой прогона). */
  get newName(): string {
    return createRunName(`AA-900527 profile r${repeat.index}`);
  },
  source: {
    description: 'AA-900527 source public description',
    addInfo: 'AA-900527 source private comments',
    releaseNotes: 'AA-900527 source release notes',
  },
  entered: {
    description: 'AA-900527 public description',
    addInfo: 'AA-900527 private comments',
    releaseNotes: 'AA-900527 release notes',
  },
  options: { replace: 'Replace profile', delete: 'Delete' },
  infoTab: /^\s*info\s*$/i,
  requiredTooltip: /^\s*This field is required\s*$/,
  stepTitles: {
    option: /^\s*1\. Choose replacement option\s*$/i,
    upload: /^\s*2\. Upload binary files\s*$/i,
    configuration: /^\s*3\. Select configuration\s*$/i,
    adjust: /^\s*4\. Adjust profile info\s*$/i,
    releaseNotes: /^\s*5\. Add release notes\s*$/i,
    confirm: /^\s*6\. Confirm replacement\s*$/i,
  },
  confirmWith: /^\s*with\s*$/,
  replacedTitle: /^\s*Profile is replaced\s*$/i,
  deleteModalTitle: /^\s*DELETE 1 item\s*$/i,
  /**
   * Адрес стенда из окружения.
   * @returns Базовый адрес AA web.
   */
  readBaseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?${LIST_QUERY}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}?${LIST_QUERY}`,
    /**
     * Строит путь API замены профиля новым профилем.
     * @param sourceId Идентификатор исходного профиля.
     * @returns Путь POST-запроса замены.
     */
    buildReplaceNewPath(sourceId: number): string {
      return `/api/ECUProfile/${sourceId}/Replacement/New`;
    },
    /**
     * Строит путь API сохранения поля INFO профиля.
     * @param id Идентификатор профиля.
     * @param field Сегмент пути поля (Description, AddInfo, ReleaseNotes).
     * @returns Путь PUT-запроса.
     */
    buildFieldPath(id: number, field: string): string {
      return `/api/ECUProfile/${id}/${field}`;
    },
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Поля INFO: ключ test-id и путь API сохранения. */
  infoFields: {
    description: 'Description',
    addInfo: 'AddInfo',
    releaseNotes: 'ReleaseNotes',
  },
  apiTimeoutMs: 60000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    prefilled:
      '1.1 Поле содержит имя исходного профиля, символ подчёркивания и UTC-дату/время открытия шага в формате YYYYMMDD_HHMM; "Public description" и "Private comments" содержат значения исходного профиля.',
    nameEmpty: '2.1 Поле "Profile name" пустое.',
    errorIcon:
      '3.1 В поле появляется круглая иконка (!), и шаг "Add release notes" не открывается.',
    tooltip: '4.1 Отображается тултип "This field is required".',
    nameValue: '5.1 Поле "Profile name" содержит введённое уникальное имя.',
    descriptionValue: '6.1 Поле "Public description" содержит введённое значение.',
    commentsValue: '7.1 Поле "Private comments" содержит введённое значение.',
    notesStep:
      '8.1 Открывается шаг "5. Add release notes"; поле предзаполнено Release notes исходного профиля.',
    notesValue: '9.1 Поле Release notes содержит введённое значение.',
    confirmStep:
      '10.1 Открывается шаг "6. Confirm replacement"; поле "with" содержит введённое уникальное имя.',
    replacedModal: '11.1 Визард закрывается и открывается модальное окно "Profile is replaced".',
    modalClosed: '12.1 Модальное окно закрывается.',
    infoValues:
      '13.1 Поля "PUBLIC DESCRIPTION", "PRIVATE COMMENTS" и "RELEASE NOTES" содержат значения, введённые в визарде.',
  },
};
