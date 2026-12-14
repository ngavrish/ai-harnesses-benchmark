import { createRunName } from './runData.js';

const CASE_ID = 'AA-900675-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Имя копии кейса с меткой прогона: "AA-900675 copy" без метки может быть занято
 * ("Name already exists", уточнение H), у параллельных воркеров и прогонов имя разное.
 */
const PROFILE_NAME = createRunName('AA-900675 copy');

/**
 * Данные кейса AA-900675-001: редактируемая копия из режима Read-only создаётся с выбранным именем профиля.
 */
export const ECU_PROFILE_EDITABLE_COPY = {
  caseId: CASE_ID,
  title: 'Редактируемая копия из режима Read-only создаётся с выбранным именем профиля',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный публичный профиль техника A (общие данные стенда, только чтение). */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  profileName: PROFILE_NAME,
  readOnlyText: 'READ-ONLY MODE',
  modalHost: 'app-ecu-profile-editable-copy-modal',
  /** Текст в DOM — "Create editable copy", верхний регистр задаёт CSS. */
  modalTitle: /^\s*CREATE EDITABLE COPY\s*$/i,
  nameLabel: /^\s*PROFILE NAME\s*$/i,
  createButton: 'Create',
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    editor: '/wp/ecueditor/',
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
  },
  /** Редактор загружает профиль и переходит на копию дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    readOnly: '1.1 Профиль открыт в режиме Read-only.',
    modal: '2.1 Открывается окно "CREATE EDITABLE COPY" с полем "PROFILE NAME".',
    nameValue: '3.1 Поле "PROFILE NAME" содержит "AA-900675 copy".',
    created: '4.1 Копия профиля создаётся с именем "AA-900675 copy".',
    listed: '5.1 Профиль "AA-900675 copy" отображается в списке профилей.',
  },
};
