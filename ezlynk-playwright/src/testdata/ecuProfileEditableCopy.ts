import { createRunName } from './runData.js';

const CASE_ID = 'AA-900675-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900675-001: редактируемая копия публичного профиля, созданная из режима Read-only
 * ECU Editor, получает выбранное имя и отображается в списке профилей DRAFT.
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
  /** Собственный публичный профиль техника A (общие данные стенда: только чтение). */
  sourceProfileName: 'AAT-REAL ECMTCM public',
  /** Имя копии из кейса с меткой прогона: копии параллельных прогонов не пересекаются. */
  copyName: createRunName('AA-900675 copy'),
  copyModal: {
    host: 'app-ecu-profile-editable-copy-modal',
    /** Заголовок окна; верхний регистр задаёт CSS. */
    title: /^\s*create editable copy\s*$/i,
    nameLabel: /^\s*profile name\s*$/i,
    createButton: 'Create',
  },
  deleteOption: 'Delete',
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    editor: '/wp/ecueditor/',
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
  },
  api: {
    copyProfile: '/api/ECUProfile/Drafts',
    deleteItems: '/api/ecuProfileItems/delete',
    draftList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    /** Список DRAFT с параметрами интерфейса: без них стенд возвращает только папки. */
  },
  apiTimeoutMs: 120000,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  /** Подгрузка следующей порции строк таблицы при прокрутке. */
  rowsPageTimeoutMs: 10000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    readOnly: '1.1 Профиль открыт в режиме Read-only.',
    copyModal: '2.1 Открывается окно "CREATE EDITABLE COPY" с полем "PROFILE NAME".',
    nameFilled: '3.1 Поле "PROFILE NAME" содержит "AA-900675 copy".',
    copyCreated: '4.1 Копия профиля создаётся с именем "AA-900675 copy".',
    copyListed: '5.1 Профиль "AA-900675 copy" отображается в списке профилей.',
  },
};
