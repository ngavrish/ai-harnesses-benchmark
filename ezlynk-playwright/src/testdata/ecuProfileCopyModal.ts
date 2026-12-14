import { createRunName } from './runData.js';

const CASE_ID = 'AA-900477-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900477-001: опции "Copy" нет у public OEM-профиля, у public редактируемого она открывает "Create a copy". */
export const ECU_PROFILE_COPY_MODAL = {
  caseId: CASE_ID,
  title:
    'Опция "Copy" отсутствует у public OEM-профиля и открывает окно "Create a copy" у public редактируемого профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя public OEM-профиля техника A (только ECM-файл, OEM "Yes") с меткой прогона. */
  get oemProfileName(): string {
    return createRunName('AA-900477 OEM');
  },
  /** Public редактируемый не-OEM профиль техника A (общие данные стенда, только читается). */
  editableProfileName: 'AAT-REAL ECMTCM 1',
  stepTitles: {
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    details: '4. Add details',
  },
  oemYes: /^\s*Yes\s*$/,
  copyOption: 'Copy',
  /** Последний пункт меню 3dot любого профиля: после его появления дропдаун дорисован. */
  lastMenuItem: 'Delete',
  /** Текст заголовка в DOM — "Create a copy"; заглавными его делает CSS. */
  copyModalTitle: /^\s*Create a copy\s*$/,
  copyModal: 'app-copy-ecu-profile-modal',
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    infoPage: new RegExp(`/wp/ecuProfile/list/public/${CAL_ID}/profile/(\\d+)/info`),
  },
  api: {
    createProfile: '/api/ECUProfile',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    /** Полные списки корня Cal ID: таблица грузит по 15 строк, профили кейса могут быть дальше. */
    folderLists: {
      public: `/api/ECUProfile/list/public/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
      draft: `/api/ECUProfile/list/draft/${CAL_ID}?owner=3&source=3&take=100&skip=0`,
    },
  },
  /** Прокрутка колесом над последней строкой таблицы для догрузки следующих 15 строк. */
  scrollStepPx: 3000,
  scrollWaitMs: 15000,
  loadTimeoutMs: 120000,
  /** Скачивание, проверка файла, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    oemNoCopy: '1.1 В дропдауне public OEM ECU-профиля опция "Copy" отсутствует.',
    editableCopy: '2.1 В дропдауне public редактируемого ECU-профиля отображается опция "Copy".',
    copyModal: '3.1 Открывается модальное окно "Create a copy".',
  },
};
