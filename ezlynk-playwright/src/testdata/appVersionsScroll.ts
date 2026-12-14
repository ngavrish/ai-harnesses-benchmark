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

const CASE_ID = 'AA-901312-001';

/** Данные кейса AA-901312-001: прокрутка списка версий приложения на вкладке "APPS". */
export const APP_VERSIONS_SCROLL = {
  caseId: CASE_ID,
  title: 'Прокрутка списка версий приложения сохраняет порядок записей и их уникальность',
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
  /**
   * Приложение, версий которого больше, чем помещается на экране (на стенде 45),
   * — у приложения по умолчанию "EZ LYNK ELD" всего 5 версий и список не прокручивается.
   */
  applicationName: 'Auto Agent',
  routes: {
    apps: '/wp/ezlynk-display/versions/apps',
  },
  api: {
    /** Список версий приложения: порции по мере прокрутки (skip/take). */
    list: '/api/admin/EZLynkDisplay/apps',
  },
  /** Доля высоты окна, на которую прокручивается список за один шаг колеса мыши. */
  scrollStepRatio: 0.8,
  /** Предел шагов прокрутки — защита от бесконечного цикла. */
  maxScrollSteps: 200,
  loginTimeoutMs: 60000,
  /** Сколько ждать догрузку следующей порции после одного шага прокрутки. */
  pageLoadTimeoutMs: 5000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    noDuplicates: '1.1 В списке версий нет повторяющихся записей.',
    orderKept:
      '1.1 Каждая запись становится доступной один раз без дублирования и изменения порядка.',
  },
};
