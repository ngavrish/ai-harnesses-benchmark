import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900300-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900300-001: опция "To drafts" в меню 3dot только у своего нерасшаренного редактируемого public-профиля. */
export const ECU_PROFILE_TO_DRAFTS_OPTION = {
  caseId: CASE_ID,
  title:
    'Опция "To drafts" в меню 3dot доступна только владельцу нерасшаренного редактируемого public-профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя создаваемого OEM-профиля (свой, нерасшаренный, не редактируемый) с меткой прогона и повтора. */
  get oemProfileName(): string {
    return `AA-900300 OEM ${runLabel.suffix}`;
  },
  /**
   * Свой нерасшаренный редактируемый public-профиль: единственный с опцией "To drafts".
   * Шаблон "AAT-REAL ECMTCM public" на стенде расшарен технику B, поэтому подготовка создаёт
   * свежий профиль: Copy шаблона (копия попадает в DRAFT) и Publish в корень папки Cal ID.
   */
  editableProfile: {
    /**
     * Возвращает имя редактируемого профиля кейса с меткой прогона и номером повтора.
     * @returns Имя создаваемого public-профиля.
     */
    get name(): string {
      return `AA-900300 editable ${runLabel.suffix}`;
    },
    owner: 'autotester',
  },
  /** Шаблон для копии редактируемого профиля. */
  templateProfileName: 'AAT-REAL ECMTCM public',
  /** Свой public-профиль, расшаренный другому технику. */
  sharedProfile: { name: 'AAT-REAL ECMTCM 1', owner: 'autotester' },
  /** Public-профиль техника B, расшаренный технику A. */
  foreignProfile: { name: 'AAT-REAL B rated', owner: 'AAT-ECU Tech B' },
  /** Условия записей по карточке GET /api/ECUProfile/<id>. */
  conditions: {
    editableSharedWithCount: 0,
    editableIsEditableProprietary: true,
    sharedMinSharedWithCount: 1,
    oemBadge: 'NOT EDITABLE',
  },
  toDraftsOption: 'To drafts',
  /** Последний пункт меню 3dot каждого профиля кейса на стенде: по нему видно, что дропдаун дорисован. */
  lastMenuItem: 'Delete',
  api: {
    profile: '/api/ECUProfile/',
  },
  loadTimeoutMs: 60000,
  /** Вход, скачивание двух файлов и создание OEM-профиля бывают дольше минуты каждое. */
  testTimeoutMs: 600000,
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 2.1 приходит в тест фикстурой expectedResult из uiExpectedResults.json.
   */
  expected: {
    menuButton: '1.1 Рядом с записью отображается кнопка с иконкой 3dot.',
  },
};
