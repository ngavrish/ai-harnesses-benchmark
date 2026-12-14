import { createRunName } from './runData.js';

const CASE_ID = 'AA-900470-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (--repeat-each в одном воркере); задаётся фикстурой перед подготовкой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900470-001: публикация draft-профиля во вложенную PUBLIC-подпапку только с TCM-файлом. */
export const ECU_PROFILE_PUBLISH_SUBFOLDER = {
  caseId: CASE_ID,
  title: 'Выбранные BIN-модули сохраняются при публикации в Public-подпапку',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Профиль-источник ECM- и TCM-файлов (только чтение). */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя draft-профиля кейса с номером повтора и меткой прогона. */
  get profileName(): string {
    return createRunName(`AA-900470 draft profile r${runLabel.repeat}`);
  },
  /** Имя исходной Draft-подпапки профиля (кейс её не называет) с номером повтора и меткой прогона. */
  get draftFolderName(): string {
    return createRunName(`AA-900470 draft folder r${runLabel.repeat}`);
  },
  /** Имя вложенной PUBLIC-подпапки Cal ID из Preconditions с номером повтора и меткой прогона. */
  get publicFolderName(): string {
    return createRunName(`AA-900470 public folder r${runLabel.repeat}`);
  },
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  ecmFile: {
    name: 'F1112C67E.bin',
    calibrationBlock: /^\s*ECM calibration file\s*$/i,
  },
  tcmFile: {
    name: 'F1112C67T.bin',
    calibrationBlock: /^\s*TCM calibration file\s*$/i,
    uploadBlock: /^\s*TCM binary file\s*$/i,
  },
  oemNo: /^\s*No\s*$/,
  createProfileOption: /^\s*Create ECU Profile\s*$/,
  options: {
    publish: 'Publish',
    toDrafts: 'To drafts',
  },
  buttons: {
    next: 'Next',
    create: 'Create',
    publish: 'Publish',
    confirm: 'Confirm',
  },
  badges: { ecm: /^\s*ECM\s*$/, tcm: /^\s*TCM\s*$/ },
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
    publishSelectFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
    draftFolderModal: /^\s*SELECT A DRAFT FOLDER\s*$/i,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  /** Размер страницы списка API при поиске профиля-источника в общем корне PUBLIC. */
  listPageSize: 100,
  api: {
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    deleteItems: '/api/ecuProfileItems/delete',
    /**
     * Формирует путь списка корня Cal ID с параметрами интерфейса и страницей на 100 элементов.
     * @param tab Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
     * @returns Путь API списка.
     */
    buildList: (tab: 'public' | 'draft'): string =>
      `/api/ECUProfile/list/${tab}/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0`,
    /**
     * Формирует тело запроса удаления одной папки, как его отправляет окно "DELETE 1 ITEM".
     * @param isDraft Папка на вкладке DRAFT.
     * @param id Идентификатор папки.
     * @returns Тело запроса удаления.
     */
    buildDeleteFolder: (isDraft: boolean, id: number): Record<string, unknown> => ({
      calId: CAL_ID,
      isDraft,
      bulkAction: { selectAllState: 0, explicitEntities: [{ id, itemType: 0 }] },
      source: 3,
      owner: 3,
      rates: [],
    }),
    createProfile: '/api/ECUProfile',
    createFolder: '/api/ecuProfileFolder',
    validateTcm: '/api/File/ValidateTcmFile',
    passwordSecret: '/api/web-application/operation/secret/password',
    /**
     * Формирует путь публикации draft-профиля.
     * @param id Идентификатор профиля.
     * @returns Путь API публикации.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    /**
     * Формирует путь перевода public-профиля в Draft.
     * @param id Идентификатор профиля.
     * @returns Путь API перевода в Draft.
     */
    buildReturnToDraft: (id: number): string => `/api/ECUProfile/${id}/ReturnToDraft`,
  },
  /** Скачивание, проверка файлов, создание и публикация на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  apiTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Publish".',
    selectFolderStep:
      '2.1 Открывается шаг "1. Select folder to publish"; корневая папка Cal ID выбрана по умолчанию.',
    subfolderSelected:
      '3.1 Рядом с выбранной подпапкой появляется иконка галочки, а рядом с корневой папкой она исчезает.',
    confirmStep:
      '4.1 Открывается шаг "2. Confirm publishing" с включёнными изменяемыми чекбоксами "ECM file" и "TCM file".',
    tcmUnchecked:
      '5.1 Чекбокс "TCM file" выключен, а включённый чекбокс "ECM file" становится неизменяемым.',
    bothChecked: '6.1 Оба чекбокса снова включены и доступны для изменения.',
    ecmUnchecked:
      '7.1 Чекбокс "ECM file" выключен, а включённый чекбокс "TCM file" становится неизменяемым.',
    wizardClosed: '8.1 Визард закрывается.',
    moved:
      '8.2 Профиль отсутствует в исходной Draft-папке и отображается в выбранной подпапке на вкладке "PUBLIC (N)".',
    badges:
      '8.3 Под именем опубликованного профиля отображается плашка "TCM", а плашка "ECM" отсутствует.',
  },
};
