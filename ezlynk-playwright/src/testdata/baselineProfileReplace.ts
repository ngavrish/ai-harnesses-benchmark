import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901181-001';

/** Данные кейса AA-901181-001: замена бинаря Baseline ECU-профиля валидным файлом. */
export const BASELINE_PROFILE_REPLACE = {
  caseId: CASE_ID,
  title:
    'После замены бинаря Baseline ECU-профиля валидным файлом на странице профиля сразу отображается новый файл',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля кейса с меткой прогона: прогоны и варианты харнеса работают на одном стенде. */
  get profileName(): string {
    return createRunName('AA-901181');
  },
  /** Имя файла замены "AA-901181-replace.bin" с меткой прогона (копия F1112C67E.bin). */
  get replaceFileName(): string {
    return `${createRunName('AA-901181-replace').replace(/\s+/g, '-')}.bin`;
  },
  originalFileName: creation.binaries.ecm.fileName,
  replaceOption: /^\s*Replace binary\s*$/,
  binaryFilesTitle: /^\s*Binary files\s*$/i,
  ecmBadge: /^\s*ECM\s*$/,
  stepTitles: {
    replace: /^\s*1\. Replace binary\s*$/i,
    info: /^\s*2\. Adjust baseline profile info\s*$/i,
  },
  routes: {
    profile: new RegExp(`${creation.routes.calId}/\\d+$`),
  },
  api: {
    /** PUT замены бинаря: /api/admin/ECUProfile/Baseline/<id>/Replace */
    replace: /^\/api\/admin\/ECUProfile\/Baseline\/\d+\/Replace$/,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Replace binary".',
    replaced:
      '4.1 На странице профиля "AA-901181" в разделе "BINARY FILES" отображается имя нового файла "AA-901181-replace.bin" вместо F1112C67E.bin.',
  },
};
