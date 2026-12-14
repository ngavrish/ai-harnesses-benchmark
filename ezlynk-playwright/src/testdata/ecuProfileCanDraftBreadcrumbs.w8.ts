import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900378-002';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900378-002: хлебные крошки вкладки CAN-команд draft-профиля. */
export const ECU_PROFILE_CAN_DRAFT_BREADCRUMBS = {
  caseId: CASE_ID,
  title: 'Хлебные крошки вкладки CAN-команд draft-профиля возвращают к списку и папке Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя собственной draft-копии "AA-900378 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900378 CAN d${runLabel.repeat}`);
  },
  commands: [{ name: 'AA-900378 cmd', description: '' }],
  caseCanTabText: /^\s*can commands \(1\)\s*$/i,
  /** Вкладка CAN-команд с любым счётчиком и без команд — для повторов удаления в Cleanup. */
  anyCanTabText: /^\s*can commands \(\d+\)\s*$/i,
  emptyCanTabText: /^\s*can commands \(0\)\s*$/i,
  /** Сколько раз Cleanup пробует удалить CAN-команду, если стенд вернул ошибку. */
  cleanupRemoveAttempts: 3,
  draftTabText: /^\s*draft \(\d+\)\s*$/i,
  draftRootCrumb: 'Draft ECU Profiles',
  routes: {
    draftList: '/wp/ecuProfile/list/draft',
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    draftFolderList: `/api/ECUProfile/list/draft/${CAL_ID}`,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    calIdRoot: '1.1 Открывается корневая папка "F_SUPERDUTY_1112_67LCA" на вкладке "DRAFT (M)".',
    crumbs:
      '3.1 Хлебные крошки имеют вид "Draft ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900378 CAN".',
    draftTab: '4.1 Открывается вкладка "DRAFT (M)" страницы раздела "ECU Profiles".',
  },
};
