import { createRunName } from './runData.js';

const CASE_ID = 'AA-900639-001';

/**
 * Формирует имя своей Custom ECM-конфигурации кейса с меткой прогона и номером повтора.
 * @param attempt — Номер повтора и попытки теста.
 * @returns Имя "AA-900639 Custom ECM r<N> <метка прогона>".
 */
function buildCustomConfigName(attempt: number): string {
  return createRunName(`AA-900639 Custom ECM r${attempt}`);
}

/** Данные кейса AA-900639-001: добавление и редактирование комментария "PRIVATE COMMENTS". */
export const CONFIGURATION_PRIVATE_COMMENTS = {
  caseId: CASE_ID,
  title: 'Добавление и редактирование комментария сохраняет введённый текст',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'На стенде нет "AAT-REAL Custom ECM": Preconditions создают свою Custom ECM-конфигурацию ' +
          '("Add configuration", sample_config.csv) с меткой прогона и пустым комментарием; Cleanup ' +
          'очищает комментарий и удаляет конфигурацию.',
      },
    ],
  },
  buildCustomConfigName,
  texts: {
    initial: 'AA-900639 comment initial',
    edited: 'AA-900639 comment edited',
  },
  /** Заголовок блока (верхний регистр — из CSS). */
  panelTitle: /^\s*private comments\s*$/i,
  selectors: {
    /** Значок карандаша блока. */
    editButton: '.textarea__content__controls-img',
    /** Поле комментария (до карандаша скрыто). */
    field: 'textarea',
    /** Кнопка с галочкой. */
    saveButton: '.textarea__content__field__actions__button-ok',
    /** Отображаемый текст комментария (или плейсхолдер, если пуст). */
    preview: 'p.textarea__content__field__field-item_text_preview',
  },
  /** Ответ сохранения комментария — любой не-GET запрос API. */
  api: { prefix: '/api/' },
  /** Таймаут теста: создание конфигурации визардом, два сохранения, очистка и удаление. */
  testTimeoutMs: 300_000,
  /** Таймаут ожидания ответа сохранения. */
  saveTimeoutMs: 60_000,
  steps: {
    firstEdit: '1.1 Поле комментария становится доступно для ввода',
    initialValue: '2.1 Поле содержит "AA-900639 comment initial"',
    initialShown: '3.1 В блоке "PRIVATE COMMENTS" отображается "AA-900639 comment initial"',
    secondEdit: '4.1 Поле комментария становится доступно для ввода',
    editedValue: '5.1 Поле содержит "AA-900639 comment edited"',
  },
  expected: '6.1 В блоке "PRIVATE COMMENTS" отображается "AA-900639 comment edited".',
};
