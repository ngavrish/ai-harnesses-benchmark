import { createRunName } from './runData.js';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит регулярное выражение "ровно одна буква" без учёта регистра.
 * @param letter — Ожидаемая буква плейсхолдера.
 * @returns Шаблон текста плейсхолдера аватара.
 */
function createLetterPattern(letter: string): RegExp {
  return new RegExp(`^\\s*${letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

const CASE_ID = 'AA-901013-001';

/** Данные кейса AA-901013-001: аватар без фото показывает первую букву имени или Email. */
export const AVATAR_LETTER_PLACEHOLDER = {
  caseId: CASE_ID,
  title:
    'Аватар без фото показывает первую букву имени или Email и позволяет добавить фото @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя из кейса ("AA-901013 name") с меткой прогона. */
  caseName: createRunName('AA-901013 name'),
  /** Первая буква имени кейса. */
  get nameLetterPattern(): RegExp {
    return createLetterPattern(this.caseName.charAt(0));
  },
  /** Первая буква {{TECH_A_EMAIL}}. */
  get emailLetterPattern(): RegExp {
    return createLetterPattern(readRequiredEnv('TECH_A_EMAIL').charAt(0));
  },
  texts: {
    profileImageKey: /^\s*Profile image\s*$/,
    nameKey: /^\s*Name\s*$/,
    uploadImage: /^\s*Upload image\s*$/,
  },
  /** Класс превью "Name", когда значение пустое (показан текст-подсказка "Enter name"). */
  emptyPreviewClass: 'placeholder',
  routes: { loginInfo: /\/wp\/loginInfo/ },
  /** Сохранение данных пользователя после галочки. */
  api: { saveUser: '/api/web-application/user' },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    nameLetter: '1.1 Вместо фото отображается плейсхолдер с первой буквой имени.',
    emailLetter: '5.1 Вместо фото отображается плейсхолдер с первой буквой Email.',
    uploadButton: '6.1 В строке "Profile image" есть кнопка "Upload image".',
  },
};
