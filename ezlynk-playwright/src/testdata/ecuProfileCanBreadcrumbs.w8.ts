import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900378-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900378-001: хлебные крошки вкладки CAN-команд публичного профиля. */
export const ECU_PROFILE_CAN_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки вкладки CAN-команд публичного профиля возвращают к списку и папке Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя собственной копии "AA-900378 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900378 CAN r${runLabel.repeat}`);
  },
  commands: [{ name: 'AA-900378 cmd', description: '' }],
  caseCanTabText: /^\s*can commands \(1\)\s*$/i,
  publicTabText: /^\s*public \(\d+\)\s*$/i,
  publicRootCrumb: 'Public ECU Profiles',
  routes: {
    publicList: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  /** Ожидание порционной подгрузки строк корня Cal ID при поиске своей строки прокруткой. */
  rowSearchTimeoutMs: 120000,
  /** Ожидание одной порции строк после прокрутки. */
  portionTimeoutMs: 15000,
  /** Шаг прокрутки колесом мыши для догрузки порции. */
  lazyWheelPx: 2000,
  expected: {
    calIdRoot: '1.1 Открывается корневая папка "F_SUPERDUTY_1112_67LCA" на вкладке "PUBLIC (N)".',
    crumbs:
      '3.1 Хлебные крошки имеют вид "Public ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900378 CAN".',
    publicTab: '4.1 Открывается вкладка "PUBLIC (N)" страницы раздела "ECU Profiles".',
  },
};
