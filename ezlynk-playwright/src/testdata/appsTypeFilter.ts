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

const CASE_ID = 'AA-901314-001';

/** Данные кейса AA-901314-001: фильтр по типу приложения на вкладке "APPS". */
export const APPS_TYPE_FILTER = {
  caseId: CASE_ID,
  title:
    'Фильтр по типу приложения оставляет на вкладке "APPS" только версии выбранного приложения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Приложение, выбираемое на шаге 1. */
  applicationName: 'EZ LYNK ELD',
  /** Другое приложение с версиями на стенде: им заполнен список до шага 1. */
  otherApplicationName: 'Auto Agent',
  /** Пункты, означающие «все приложения» / пустой выбор, если бы они были в списке. */
  allApplicationsOption: /^\s*(All|All apps|All applications|Any|)\s*$/i,
  routes: {
    apps: '/wp/ezlynk-display/versions/apps',
  },
  api: {
    /** Список версий выбранного приложения порциями (skip/take, applicationId). */
    list: '/api/admin/EZLynkDisplay/apps',
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    selectedApplication: '1.1 В фильтре выбрано приложение "EZ LYNK ELD".',
    otherVersionsHidden: '1.1 Версии других приложений не отображаются.',
    onlySelectedVersions: '1.1 В списке отображаются только версии приложения "EZ LYNK ELD".',
    noAllOption:
      '2.1 Решение заказчика 07.12: режима «все приложения» на стенде нет — в списке выбора нет пустого пункта и пункта "All".',
    bothApplicationsOffered:
      '2.1 В списке выбора доступны "EZ LYNK ELD" и другое приложение ("Auto Agent").',
    filterAfterReset:
      '2.1 После сброса фильтра вкладка открывается с приложением "EZ LYNK ELD" в адресе.',
    versionsAfterReset:
      '2.1 После сброса фильтра в списке снова отображаются версии приложения "EZ LYNK ELD" (по решению заказчика 07.12 — поведение стенда: версии одного выбранного приложения).',
  },
};
