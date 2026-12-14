import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900391-001';
const LINE_COUNT = 20;

/** Данные кейса AA-900391-001: вертикальный скролл области строк визарда CAN-команды. */
export const ECU_PROFILE_CAN_LINES_VERTICAL_SCROLL = {
  caseId: CASE_ID,
  title:
    'Вертикальный скролл строк визарда CAN-команды открывает строки за пределами видимой области',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя собственной публичной копии "AAT-REAL ECMTCM public" с меткой прогона. */
  profileName: createRunName('AA-900391 CAN'),
  /** Имя CAN-команды на шаге "1. Add command" с меткой прогона (команда не сохраняется). */
  commandName: createRunName('AA-900391 cmd'),
  copyOption: 'Copy',
  createButton: 'Create',
  nextButton: 'Next',
  profileCreatedTitle: 'PROFILE CREATED',
  infoTabText: /^\s*info\s*$/i,
  emptyCanTabText: /^\s*can commands \(0\)\s*$/i,
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  addLineText: 'Add line',
  lineCount: LINE_COUNT,
  /** Ожидаемая нумерация строк: "Line 1" … "Line 20". */
  lineNames: Array.from({ length: LINE_COUNT }, (_, index) => `Line ${index + 1}`),
  /** Задержка app-button между кликами: более ранний клик стенд молча игнорирует. */
  buttonClickDelayMs: 300,
  /** Сдвиг колеса мыши за один шаг прокрутки, px. */
  wheelStepPx: 2000,
  scrollWaitMs: 15000,
  routes: {
    publicFolder: '/wp/ecuProfile/list/public/F_SUPERDUTY_1112_67LCA',
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
  },
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    hiddenLinesShown:
      '1.1 Отображаются строки, которые до прокрутки находились за пределами видимой области.',
    numberingKept: '1.2 Нумерация строк сохраняет исходный порядок без пропусков и дубликатов.',
  },
};
