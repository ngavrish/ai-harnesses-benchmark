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

const CASE_ID = 'AA-900780-001';

/** Однотонное PNG-изображение кейса: имя файла с меткой прогона и цвет заливки (RGB). */
export type CaseImage = { name: string; rgb: [number, number, number] };

/**
 * Данные кейса AA-900780-001: на странице "Edit information" Technician App Information новое
 * изображение заменяет текущее, а крестик удаляет его. Изображение техника — общая настройка
 * учётки TECH_A, поэтому тест помечен @serial, а исходное изображение возвращается в Cleanup.
 */
export const TECHNICIAN_APP_IMAGE_REPLACE = {
  caseId: CASE_ID,
  title: 'Новое изображение заменяет текущее, крестик удаляет его @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Изображение A ("AA-900780-A.png"), заданное технику в Preconditions. */
  imageA: { name: `${createRunName('AA-900780-A')}.png`, rgb: [31, 138, 112] } as CaseImage,
  /** Изображение B ("AA-900780-B.png"), которое выбирается на шаге 4. */
  imageB: { name: `${createRunName('AA-900780-B')}.png`, rgb: [200, 30, 30] } as CaseImage,
  imageSizePx: 200,
  /** Допуск по каждому каналу цвета (сжатие/масштабирование изображения стендом). */
  colorTolerance: 12,
  overviewTitle: /^\s*Overview\s*$/i,
  editInformationOption: 'Edit information',
  uploadButton: 'Upload image',
  modalTitle: 'EDIT YOUR AVATAR',
  saveButton: 'Save',
  breadcrumbLink: 'Technician App Information',
  routes: {
    settings: '/wp/settings/technician-app-information',
    settingsEdit: '/wp/settings/technician-app-information/edit',
    onboarding: '/wp/onboarding',
  },
  api: {
    saveSettings: '/api/company/technicianAppInformation',
    logo: '/api/Company/me/Logo',
  },
  loginTimeoutMs: 60000,
  saveTimeoutMs: 30000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownOpened: '1.1 Открывается дропдаун с опцией "Edit information".',
    editPageOpened: '2.1 Открывается страница редактирования.',
    imageReplaced: '5.1 Вместо изображения A отображается изображение B.',
    imageRemoved: '7.1 Изображение удалено.',
  },
};
