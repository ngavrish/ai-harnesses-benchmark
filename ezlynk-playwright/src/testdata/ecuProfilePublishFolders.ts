import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900468-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900468-001: визард публикации открывается со списком Public-папок Cal ID. */
export const ECU_PROFILE_PUBLISH_FOLDERS = {
  caseId: CASE_ID,
  title: 'Визард публикации открывается со списком Public-папок Cal ID',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя draft-копии кейса с меткой прогона и номером повтора. */
  get profileName(): string {
    return `AA-900468 publish ${runLabel.suffix}`;
  },
  copyOption: 'Copy',
  publishOption: 'Publish',
  cancelButton: 'Cancel',
  profileCreatedTitle: 'PROFILE CREATED',
  selectFolderTitle: /^\s*1\. Select folder to publish\s*$/i,
  routes: {
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    hierarchy: '/api/ecuProfileItems/hierarchy',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  /** Копирование и удаление профиля на стенде бывают дольше тайм-аута метода. */
  slowResponseTimeoutMs: 120000,
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Publish".',
    selectFolder: '2.1 Открывается визард публикации на шаге "1. Select folder to publish".',
    folders:
      '2.2 В списке отображаются корневая папка Cal ID и те же вложенные подпапки, что на вкладке "PUBLIC (N)".',
    rootSelected:
      '2.3 Корневая папка Cal ID выбрана по умолчанию, и рядом с её названием отображается иконка галочки.',
  },
};
