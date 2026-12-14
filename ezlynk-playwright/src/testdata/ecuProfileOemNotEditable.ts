import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900277-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900277-001: OEM-профиль показывает плашку "NOT EDITABLE" вместо плашек модулей. */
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
  /** Имя профиля "AA-900277 OEM" с меткой прогона, чтобы параллельные варианты не пересекались. */
  get profileName(): string {
    return `AA-900277 OEM ${readRunTag()}`;
  },
  oemYes: /^\s*Yes\s*$/,
  stepTitles: {
    details: /^\s*\d\. Add details\s*$/i,
    createAs: /^\s*\d\. Create as\s*$/i,
  },
  /** Точный текст плашки OEM-профиля и плашек модулей. */
  badgeTexts: {
    notEditable: /^\s*NOT EDITABLE\s*$/,
    module: /^\s*(ECM|TCM)\s*$/,
  },
  api: { createProfile: '/api/ECUProfile' },
  /** Скачивание, проверка файлов, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    notEditable: '1.1 Под названием профиля отображается плашка "NOT EDITABLE".',
    noModules: '1.2 Плашки "ECM" и "TCM" под названием OEM-профиля не отображаются.',
  },
};
