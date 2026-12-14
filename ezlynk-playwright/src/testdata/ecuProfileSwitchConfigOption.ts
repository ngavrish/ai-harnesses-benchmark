import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900308-001';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900308-001: опция "Switch configuration" в меню 3dot есть только у собственных редактируемых профилей. */
export const ECU_PROFILE_SWITCH_CONFIG_OPTION = {
  caseId: CASE_ID,
  title:
    'Опция "Switch configuration" в меню 3dot доступна только собственным редактируемым public- и draft-профилям',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  runLabel,
  /** Имя создаваемого OEM-профиля (только ECM-файл, OEM "Yes") с меткой прогона и повтора. */
  get oemProfileName(): string {
    return `AA-900308 OEM ${runLabel.suffix}`;
  },
  /** Владелец OEM-профиля в столбце "Owner" — компания техника A. */
  oemProfileOwner: 'autotester',
  /** Собственный редактируемый public-профиль техника A в корне папки Cal ID вкладки PUBLIC. */
  ownPublicProfile: { name: 'AAT-REAL ECMTCM 1', owner: 'autotester' },
  /** Редактируемый public-профиль техника B, расшаренный технику A. */
  foreignPublicProfile: { name: 'AAT-REAL B rated', owner: 'AAT-ECU Tech B' },
  /** Собственный редактируемый draft-профиль корня той же папки Cal ID вкладки DRAFT. */
  draftProfile: { name: 'AAT-REAL AA-900675 copy', owner: 'autotester' },
  /** Плашка OEM-профиля в строке таблицы папки. */
  oemBadge: 'NOT EDITABLE',
  switchConfigOption: 'Switch configuration',
  /** Последний пункт меню 3dot любого профиля: после его появления дропдаун дорисован. */
  lastMenuItem: 'Delete',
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
