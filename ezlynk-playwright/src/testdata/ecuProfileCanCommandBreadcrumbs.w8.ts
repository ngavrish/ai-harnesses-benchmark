import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900398-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900398-001: хлебные крошки страницы CAN-команды публичного профиля. */
export const ECU_PROFILE_CAN_COMMAND_BREADCRUMBS = {
  caseId: CASE_ID,
  title:
    'Хлебные крошки страницы CAN-команды публичного профиля возвращают к профилю, командам и папке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя собственной копии "AA-900398 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900398 CAN r${runLabel.repeat}`);
  },
  /** Команда кейса: описание пустое; живёт только в копии этого прогона. */
  command: { name: 'AA-900398 cmd', description: '' },
  publicRootCrumb: 'Public ECU Profiles',
  canCommandsCrumb: 'CAN commands',
  canTabText: /^\s*can commands \(1\)\s*$/i,
  infoTabText: /^\s*info\s*$/i,
  publicTabText: /^\s*public \(\d+\)\s*$/i,
  routes: {
    publicList: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    publicFolderList: `/api/ECUProfile/list/public/${CAL_ID}`,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    canTab: '1.1 Открывается вкладка "CAN COMMANDS (Y)" выбранного ECU-профиля.',
    crumbs:
      '2.1 Хлебные крошки имеют вид "Public ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900398 CAN > CAN commands > AA-900398 cmd".',
    infoTab: '3.1 Открывается вкладка "INFO" страницы выбранного ECU-профиля.',
    calIdRoot: '6.1 Открывается корневая папка "F_SUPERDUTY_1112_67LCA" на вкладке "PUBLIC (N)".',
    publicTab: '10.1 Открывается вкладка "PUBLIC (N)" страницы раздела "ECU Profiles".',
  },
};
