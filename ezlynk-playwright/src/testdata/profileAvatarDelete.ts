import { createRunName } from './runData.js';

const CASE_ID = 'AA-901015-001';

/** Имя файла изображения кейса с меткой прогона: одно на процесс воркера (загрузка и Cleanup). */
const AVATAR_FILE_NAME = `${createRunName('AA-901015 avatar')}.png`;

/** Данные кейса AA-901015-001: крестик в углу фото профиля на "Login Information" удаляет аватар. */
export const PROFILE_AVATAR_DELETE = {
  caseId: CASE_ID,
  /** Фото профиля — общее состояние учётки TECH_A, поэтому @serial. */
  title: 'Крестик в углу фото профиля удаляет аватар @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Медленный стенд: вход, загрузка фото и повторное открытие экрана. */
  testTimeoutMs: 300000,
  /** Файл изображения "AA-901015 avatar.png" с меткой прогона. */
  avatarFile: {
    name: AVATAR_FILE_NAME,
    mimeType: 'image/png',
    sizePx: 200,
  },
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 Аватар удалён.',
};
