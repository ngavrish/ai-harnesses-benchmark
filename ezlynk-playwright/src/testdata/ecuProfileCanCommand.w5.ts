import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900396-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900396-001: создание CAN-команды кнопкой "Save" на шаге выбора repeat rate. */
export const ECU_PROFILE_CAN_COMMAND = {
  caseId: CASE_ID,
  title: 'Кнопка "Save" на шаге выбора repeat rate создаёт CAN-команду',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя копии с меткой прогона, чтобы параллельные варианты не мешали друг другу. */
  get profileName(): string {
    return `AA-900396 CAN ${readRunTag()}`;
  },
  copyOption: 'Copy',
  profileCreatedTitle: 'PROFILE CREATED',
  command: {
    name: 'AA-900396 cmd',
    description: 'AA-900396 description',
    lineNumber: 'Line 1',
    arbIdColumn: 'Arb id',
    arbId: '7E0',
    byte1Column: 'byte 1',
    byte1: '01',
  },
  step1Title: '1. Add command',
  step2Title: '2. Add command',
  step3Title: '3. Select repeat rate',
  removeCommandOption: 'Remove CAN command',
  initialCanTab: /^\s*can commands \(0\)\s*$/i,
  createdCanTab: /^\s*can commands \(1\)\s*$/i,
  routes: {
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    publicList: `/api/ECUProfile/list/public/${CAL_ID}`,
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    canCommands: '/api/ECUProfileCANCommands/',
    deleteItems: '/api/ecuProfileItems/delete',
  },
  listTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    repeatRateStep: '1.1 Открывается шаг "3. Select repeat rate".',
    wizardClosed: '2.1 Визард создания CAN-команды закрывается.',
    canTabOpened: '2.2 Открывается вкладка "CAN COMMANDS (Y)" выбранного ECU-профиля.',
    rowAdded: '2.3 В таблице появляется строка "AA-900396 cmd" с введённым описанием.',
  },
};
