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

const CASE_ID = 'AA-900459-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Техник сессии кейса: A — автор первого demo-профиля, B — второй независимый техник. */
export type DemoRepeatTechnician = 'TECH_A' | 'TECH_B';

/** Данные кейса AA-900459-001: повторное создание demo-профиля до истечения 48 часов. */
export const DEMO_REPEAT_CREATION = {
  caseId: CASE_ID,
  title: 'До истечения 48 часов повторное создание demo-профиля доступно обоим техникам',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Общие стендовые baseline-профили Cal ID (только ECM — на шаге 3 одна секция); только читаются. */
  baselines: {
    a: 'AAtool_test_1(22.01)',
    b: 'test new baseline profile with only ECM file',
  },
  /** Конфигурации ECM: A — Default (видна обоим техникам), B — Extended техника A; только читаются. */
  configs: {
    a: 'Ford 2011-2012 6.7L PK/CC - Engine_081423',
    b: 'AAT-REAL Extended ECM',
  },
  /** Заголовки шагов визарда в DOM; заглавные буквы рисует CSS. */
  stepTitles: {
    vehicles: '1. Review applicable vehicles',
    binary: '2. Select demo binary',
    configuration: '3. Select configuration',
    viewDemo: '4. View demo',
  },
  editorTitle: 'ECU EDITOR',
  disclaimerTitle: 'DISCLAIMER',
  /** Заголовок документа ECU Editor demo-профиля. */
  documentTitle: 'Demo ECU Profile - ECU Editor',
  /** Адрес ECU Editor demo-профиля: /wp/ecueditor/{id}?ecuProfileReturnUrl=... */
  editorUrlPattern: /\/wp\/ecueditor\/(\d+)\?ecuProfileReturnUrl=/,
  routes: {
    calIdRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    onboarding: '/wp/onboarding',
    blank: 'about:blank',
  },
  /** Адрес стенда и учётные данные техников читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      TECH_A: {
        email: readRequiredEnv('TECH_A_EMAIL'),
        password: readRequiredEnv('TECH_A_PASSWORD'),
      },
      TECH_B: {
        email: readRequiredEnv('TECH_B_EMAIL'),
        password: readRequiredEnv('TECH_B_PASSWORD'),
      },
    };
  },
  loginTimeoutMs: 90000,
  /** "Open" создаёт demo-профиль (до ~10 с) и загружает ECU Editor. */
  openTimeoutMs: 120000,
  /** Подготовка: три входа и первый demo-профиль; сценарий создаёт ещё два. */
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    savedUrl:
      '1.1 Открывается страница "ECU EDITOR" для ранее созданного demo ECU-профиля; снова отображается модальное окно "DISCLAIMER".',
    firstBinaries:
      '4.1 На шаге "2. Select demo binary" первому технику доступны baseline-профили A и B.',
    firstConfigs:
      '6.1 На шаге "3. Select configuration" первому технику доступны конфигурации A и B.',
    firstSecondDemo:
      '9.1 В той же вкладке открывается "ECU EDITOR" для второго demo ECU-профиля первого техника с модальным окном "DISCLAIMER".',
    secondBinary:
      '12.1 На шаге "2. Select demo binary" второму технику доступен baseline-профиль A независимо от demo ECU-профилей первого техника.',
    secondConfig: '14.1 На шаге "3. Select configuration" второму технику доступна конфигурация A.',
    secondDemo:
      '17.1 В той же вкладке открывается "ECU EDITOR" для demo ECU-профиля второго техника с модальным окном "DISCLAIMER".',
  },
};
