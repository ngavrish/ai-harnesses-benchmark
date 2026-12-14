import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900478-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Данные кейса AA-900478-001: копия ECU-профиля с включённым по умолчанию "Open in editor"
 * открывается в ECU Editor в новой вкладке.
 */
export const ECU_PROFILE_COPY_OPEN_EDITOR = {
  caseId: CASE_ID,
  title: 'Копия открывается в ECU Editor при включённом чекбоксе "Open in editor"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный public-профиль техника A в корне Cal ID; имя на стенде уникально. */
  sourceProfileName: 'AAT-REAL pub 5',
  /** Имя копии с меткой прогона, чтобы параллельные варианты не путали копии. */
  get copyName(): string {
    return `AA-900478 copy ${readRunTag()}`;
  },
  copyOption: 'Copy',
  copyModal: 'app-copy-ecu-profile-modal',
  /** Текст заголовка в DOM — "Create a copy"; заглавными его делает CSS. */
  copyModalTitle: /^\s*Create a copy\s*$/i,
  createButton: 'Create',
  /** Заголовок страницы редактора в DOM — "ecu editor"; заглавными его делает CSS. */
  editorTitle: /^\s*ECU EDITOR\s*$/i,
  editorPlaceholder: /^\s*To start editing, choose a map on the left\s*$/,
  routes: {
    /**
     * Формирует шаблон адреса ECU Editor созданной копии.
     * @param id Идентификатор копии.
     * @returns Регулярное выражение адреса.
     */
    buildEditorUrl: (id: number): RegExp => new RegExp(`/wp/ecueditor/${id}(\\?.*)?$`),
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
  },
  /** Ответы копирования и загрузки списков на стенде бывают дольше минуты. */
  apiTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    menu: '1.1 Открывается дропдаун с опцией "Copy".',
    copyModal:
      '2.1 Открывается модальное окно "Create a copy"; чекбокс "Open in editor" включён по умолчанию.',
    editorTab: '3.1 В новой вкладке браузера открывается страница "ECU EDITOR".',
    placeholder:
      '3.2 На странице отображается плейсхолдер "To start editing, choose a map on the left".',
    copyName: '3.3 В верхнем правом углу отображается имя созданной копии.',
  },
};
