import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900419-001';

/** Данные кейса AA-900419-001: шаг "6. Create as" по умолчанию выбирает Draft и "Open in Editor". */
export const ECU_PROFILE_CREATE_AS_DEFAULTS = {
  caseId: CASE_ID,
  title: 'Шаг "6. Create as" по умолчанию выбирает DRAFT PROFILE и "Open in Editor"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя профиля в визарде с меткой прогона; профиль в кейсе не создаётся. */
  get profileName(): string {
    return createRunName('AA-900419 profile');
  },
  stepTitles: {
    details: '5. Add details',
    createAs: '6. Create as',
  },
  /** Подписи тогглов: в DOM текст в обычном регистре, верхний регистр задаёт CSS. */
  toggleLabels: {
    draft: 'Draft profile',
    public: 'Public profile',
  },
  openInEditorLabel: 'Open in Editor',
  /** Скачивание файла и ответы стенда бывают дольше минуты. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    createAsStep: '1.1 Открывается шаг "6. Create as".',
    draftSelected:
      '1.2 Отображаются тогглы "DRAFT PROFILE" и "PUBLIC PROFILE"; выбран "DRAFT PROFILE".',
    openInEditorOn: '1.3 Чекбокс "Open in Editor" включён.',
  },
};
