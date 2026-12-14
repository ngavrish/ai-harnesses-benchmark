import { createRunName } from './runData.w5.js';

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

const CASE_ID = 'AA-901257-001';

/** Данные кейса AA-901257-001: Release Notes, добавленные через "Add notes", сохраняются и отображаются в списке. */
export const RELEASE_NOTES_ADD = {
  caseId: CASE_ID,
  title: 'Release Notes, добавленные через "Add notes", сохраняются и отображаются в списке',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора AA и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /**
   * Вводимые значения из Test Data кейса. Поле "Version" ограничено 15 символами, поэтому метка прогона
   * добавлена к тексту заметок: по нему строка находится и удаляется.
   */
  note: {
    platform: 'Technician portal',
    version: 'AA-901257',
    notes: createRunName('AA-901257 test notes'),
  },
  loginTimeoutMs: 60000,
  routes: { firmware: '/wp/firmware/', cloudTab: '/wp/administration/release-notes/cloud' },
  /** API списка вкладки CLOUD, сохранения и удаления записи. */
  api: { cloudList: '/api/admin/release-notes/cloud', releaseNotes: '/api/admin/release-notes' },
  /** Видимые названия кнопок раздела, окна "ADD NOTES", меню 3dot и окна "DELETE RELEASE NOTES". */
  buttons: { logIn: 'Log in', addNotes: 'Add notes', add: 'Add', delete: 'Delete' },
  /** Заголовок окна добавления записи. */
  addModalTitle: 'ADD NOTES',
  /** Заголовок окна подтверждения удаления. */
  deleteModalTitle: 'DELETE RELEASE NOTES',
  /** Индексы ячеек строки: Version, Platform, Release Notes. */
  cells: { version: 0, platform: 1, notes: 4 },
  /**
   * Подтверждение сохранения так, как его показывает стенд (решение заказчика 07.12.2026, перепроверено
   * 10.12.2026): сервер принял запись (HTTP 200) и окно "ADD NOTES" закрылось; отдельного toast нет.
   */
  savedConfirmation: { status: 200, addModalOpen: false },
  /** Сколько ждать закрытия окна "ADD NOTES" после ответа на сохранение. */
  modalCloseTimeoutMs: 15000,
  /** Шаг прокрутки колесом, после которого бесконечная прокрутка подгружает следующую страницу. */
  scrollStepPx: 5000,
};
