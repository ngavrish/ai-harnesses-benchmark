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

const CASE_ID = 'AA-901014-001';

/** Имя файла изображения кейса с меткой прогона: одно на процесс воркера (загрузка и Cleanup). */
const AVATAR_FILE_NAME = `${createRunName('AA-901014 avatar')}.png`;

/** Данные кейса AA-901014-001: "Upload image" на "Login Information" добавляет фото профиля. */
export const PROFILE_AVATAR_UPLOAD = {
  caseId: CASE_ID,
  /** Фото профиля — общее состояние учётки TECH_A, поэтому @serial. */
  title: '"Upload image" добавляет фото профиля @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Медленный стенд: вход и первая загрузка портала занимают до минуты. */
  testTimeoutMs: 240000,
  loginTimeoutMs: 60000,
  saveTimeoutMs: 60000,
  routes: { onboarding: '/wp/onboarding', loginInfo: '/wp/loginInfo' },
  /** Пункт меню пользователя и заголовок экрана. */
  menuItem: 'Login info',
  screenTitle: 'Login Information',
  uploadButton: 'Upload image',
  modalTitle: 'EDIT YOUR AVATAR',
  saveButton: 'Save',
  /** Запрос сохранения пользователя (фото и имя) — им же удаляется фото. */
  saveUserPath: '/api/web-application/user',
  /** Файл изображения "AA-901014 avatar.png" с меткой прогона. */
  avatarFile: {
    name: AVATAR_FILE_NAME,
    mimeType: 'image/png',
    sizePx: 200,
  },
  /** Пункт 3.1 — финальная проверка сценария. */
  expected: '3.1 Фото добавлено и отображается как аватар.',
};
