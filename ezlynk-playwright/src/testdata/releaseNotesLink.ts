import { createRunName } from './runData.js';

const CASE_ID = 'AA-901259-001';
const ORIGINAL_NOTES = createRunName('AA-901259 original notes');
const LINK = 'https://example.com';

/** Данные кейса AA-901259-001: ссылка в тексте Release Notes открывается по нажатию. */
export const RELEASE_NOTES_LINK = {
  caseId: CASE_ID,
  title: 'Ссылка в тексте Release Notes открывается по нажатию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Тестовая запись из Preconditions. Поле "Version" ограничено 15 символами, поэтому метка прогона
   * добавлена к тексту заметок: по версии и метке строка находится до и после изменения текста.
   */
  note: {
    platform: 'Technician portal',
    version: 'AA-901259',
    notes: ORIGINAL_NOTES,
  },
  /** URL ссылки из Test Data. */
  link: LINK,
  /** Текст после шага 3: ссылка добавлена в конец исходного текста. */
  editedNotes: `${ORIGINAL_NOTES} ${LINK}`,
  /** Адрес страницы, которая открывается по ссылке (браузер добавляет завершающий "/"). */
  openedUrl: `${LINK}/`,
  /** Заголовок окна просмотра записи. */
  viewModalTitle: 'VIEW NOTES',
  /** Промежуточные ожидаемые результаты кейса (6.1 — в uiExpectedResults.json). */
  expected: {
    editOption: '1.1 Открывается дропдаун с опцией "Edit".',
    linkShown: '4.1 В тексте записи отображается ссылка.',
  },
};
