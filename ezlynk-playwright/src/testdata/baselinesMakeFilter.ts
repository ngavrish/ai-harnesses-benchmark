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

const CASE_ID = 'AA-901176-001';

/** Данные кейса AA-901176-001: фильтр "Vehicle make" на вкладке "BASELINES". */
export const BASELINES_MAKE_FILTER = {
  caseId: CASE_ID,
  title: 'Фильтр "Vehicle make" оставляет в списке Cal ID только выбранного производителя',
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
  viewport: { width: 1280, height: 720 },
  menu: {
    /** Пункт меню администратора, видимый сразу после входа. */
    supportLogs: 'a.sidebar-item[href="/wp/log/support/list"]',
    vehicleConfiguration: 'Vehicle Configuration',
    baselinesAndConfigurations: 'a[href="/wp/administration/ecuProfile/"]',
  },
  routes: {
    baselines: '/wp/administration/ecuProfile/baselines',
  },
  api: {
    /** Список Cal ID вкладки "BASELINES": порции skip/take, производитель в value.make.name. */
    list: '/api/admin/ECUProfile/Baseline/list',
    /** Размер порции для чтения всего списка Cal ID одним запросом в Preconditions. */
    fullListTake: 2000,
  },
  filter: {
    /** Подпись кнопки фильтра без выбранных производителей. */
    label: 'Vehicle make',
    /** Производитель, выбираемый в шаге 2. */
    make: 'Heavy Duty Cummins',
    /** Параметр запроса списка, который добавляет выбранный производитель. */
    makeParam: 'cummins',
    /** Подпись кнопки фильтра после выбора одного производителя. */
    selectedLabel: '1 vehicle make',
  },
  /** Cal ID производителя Ford из Preconditions кейса. */
  fordCalIds: ['F_SUPERDUTY_1112_67LCA', 'F_F150_1820_30LA'],
  /** Расстояние одного шага колеса мыши при догрузке списка, px. */
  wheelStepPx: 600,
  loginTimeoutMs: 60000,
  listTimeoutMs: 60000,
  testTimeoutMs: 240000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    label: '2.1 На кнопке фильтра отображается "1 vehicle make".',
    onlySelectedMake:
      '2.1 В списке остаются только Cal ID выбранного производителя: все строки — записанные Cal ID "Heavy Duty Cummins".',
    noFord:
      '2.1 В списке остаются только Cal ID выбранного производителя: Cal ID Ford в списке нет.',
    full: '2.1 На кнопке фильтра отображается "1 vehicle make"; в списке остаются только Cal ID выбранного производителя.',
  },
};
