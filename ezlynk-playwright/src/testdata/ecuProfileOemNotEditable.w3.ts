import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900277-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона и номер повтора теста; задаётся фикстурой перед подготовкой. */
const runLabel = { suffix: `${readRunTag()}-r0` };

/** Данные кейса AA-900277-001: OEM-профиль отображает плашку "NOT EDITABLE" вместо модулей. */
export const ECU_PROFILE_OEM_NOT_EDITABLE = {
  caseId: CASE_ID,
  title: 'OEM-профиль отображает плашку "NOT EDITABLE" вместо модулей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  runLabel,
  /** Имя создаваемого OEM-профиля с меткой прогона и номером повтора. */
  get profileName(): string {
    return `AA-900277 OEM ${runLabel.suffix}`;
  },
  oemYes: /^\s*Yes\s*$/,
  oemTypeRow: /Proprietary\s*\/\s*OEM/i,
  badges: {
    notEditable: /^\s*NOT EDITABLE\s*$/,
    ecm: /^\s*ECM\s*$/,
    tcm: /^\s*TCM\s*$/,
  },
  /** Шаги визарда при двух OEM-файлах: после загрузки сразу "4. Add details" с кнопкой "Create". */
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
    validateTcm: '/api/File/ValidateTcmFile',
  },
  /** Проверка файла и создание профиля на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  listTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    notEditable: '1.1 Под названием профиля отображается плашка "NOT EDITABLE".',
    noModules: '1.2 Плашки "ECM" и "TCM" под названием OEM-профиля не отображаются.',
  },
};
