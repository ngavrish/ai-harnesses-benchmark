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

const CASE_ID = 'AA-900695-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900695-001: опция "Manage tiers" меню профиля ECU Editor только для своих профилей. */
export const ECU_PROFILE_MANAGE_TIERS_ACCESS = {
  caseId: CASE_ID,
  title: '"Manage tiers" доступен только для собственных профилей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Адрес стенда из окружения. */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /** Учётные данные техника B ("AAT-ECU Tech B") читаются только из окружения. */
  get technicianB(): { email: string; password: string } {
    return {
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  /** Собственный профиль техника A. */
  ownProfileName: 'AAT-REAL ECMTCM 1',
  /** Профиль, расшаренный техником B. */
  sharedProfileName: 'AAT-REAL B rated',
  options: { openInEditor: 'Open in Editor' },
  menu: {
    profileInfo: 'Profile info',
    createEditableCopy: 'Create editable copy',
    manageTiers: 'Manage tiers',
  },
  routes: {
    ecuProfiles: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    editor: '/wp/ecueditor/',
    onboarding: '/wp/onboarding',
  },
  api: {
    /** Список корня Cal ID с параметрами интерфейса: без них стенд возвращает только папки. */
    publicList: `/api/ECUProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3&take=100&skip=0`,
  },
  loginTimeoutMs: 60000,
  /** Редактор загружает профиль и дерево мап дольше тайм-аута метода по умолчанию. */
  editorTimeoutMs: 120000,
  testTimeoutMs: 400000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ownOpened: '1.1 Профиль открыт в ECU Editor.',
    ownHasManageTiers: '2.1 В меню профиля доступна опция "Manage tiers".',
    sharedOpened: '3.1 Профиль открыт в ECU Editor.',
    // Текст 4.1 — expectedResult фикстуры из uiExpectedResults.json.
  },
};
