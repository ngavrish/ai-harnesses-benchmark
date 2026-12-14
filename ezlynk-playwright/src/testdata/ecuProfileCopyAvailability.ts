import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900304-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900304-001: опция "Copy" в меню 3dot есть у редактируемых своих и расшаренных профилей и отсутствует у OEM. */
export const ECU_PROFILE_COPY_AVAILABILITY = {
  caseId: CASE_ID,
  title:
    'Опция "Copy" в меню 3dot доступна редактируемым собственным и расшаренным профилям и отсутствует у OEM-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя создаваемого OEM-профиля (только ECM-файл, OEM "Yes") с меткой прогона и повтора. */
  get oemProfileName(): string {
    return `AA-900304 OEM ${runLabel.suffix}`;
  },
  /** Владелец OEM-профиля в столбце "Owner" — компания техника A. */
  oemProfileOwner: 'autotester',
  /** Редактируемые public-профили корня папки Cal ID вкладки PUBLIC и их владельцы. */
  publicProfiles: [
    /** Собственный public-профиль техника A. */
    { name: 'AAT-REAL ECMTCM 1', owner: 'autotester' },
    /** Public-профиль техника B, расшаренный технику A. */
    { name: 'AAT-REAL B rated', owner: 'AAT-ECU Tech B' },
  ],
  /** Собственный редактируемый draft-профиль корня той же папки Cal ID вкладки DRAFT. */
  draftProfile: { name: 'AAT-REAL AA-900675 copy', owner: 'autotester' },
  /** Плашка OEM-профиля в строке таблицы папки. */
  oemBadge: 'NOT EDITABLE',
  copyOption: 'Copy',
  /** Последний пункт меню 3dot любого профиля: после его появления дропдаун дорисован. */
  lastMenuItem: 'Delete',
  /** Шаги визарда при одном OEM ECM-файле: после загрузки сразу "4. Add details" с кнопкой "Create". */
  stepTitles: {
    review: /^\s*1\. Review applicable vehicles\s*$/i,
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    details: /^\s*4\. Add details\s*$/i,
  },
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    createProfile: '/api/ECUProfile',
    profile: '/api/ECUProfile/',
  },
  /** Признак редактируемого профиля в карточке GET /api/ECUProfile/<id>. */
  editableIsEditableProprietary: true,
  /** Проверка файла и создание профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  loadTimeoutMs: 60000,
  /** Вход, скачивание ECM-файла, создание OEM-профиля и две папки Cal ID бывают дольше минуты каждое. */
  testTimeoutMs: 600000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
