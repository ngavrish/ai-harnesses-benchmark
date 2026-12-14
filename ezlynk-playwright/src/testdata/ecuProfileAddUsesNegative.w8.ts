import { ECU_PROFILE_ADD_USES_MODAL } from './ecuProfileAddUsesModal.w8.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900360-001';
const CAL_ID = ECU_PROFILE_ADD_USES_MODAL.calId;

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

/** Подготовка шары кейса: своя public-копия с рейт-тегом, который не использует ни один тест. */
const share = {
  ...ECU_PROFILE_ADD_USES_MODAL,
  /** Собственная public-копия кейса; стартовая страница — окно "Add uses" на её вкладке шаринга. */
  profileName: createRunName('AA-900360-001 add uses'),
  /** Рейт-тег копии: uses техника B по нему, выданные прогоном, Cleanup возвращает. */
  rateTag: 'Rate X',
  /** "Add uses:" при создании шары; Y читается с плашки техника B. */
  sharedUses: 3,
};

/** Данные подготовки шары кейса (копия, рейт-тег, uses шары). */
export type AddUsesShareData = typeof share;

/** Данные кейса AA-900360-001: "Add uses" изменяет остаток и отклоняет отрицательный итог. */
export const ECU_PROFILE_ADD_USES_NEGATIVE = {
  caseId: CASE_ID,
  /** Остаток uses техника B по рейт-тегу копии общий для аккаунта: тест восстанавливает его и идёт отдельно. */
  title: '"Add uses" изменяет остаток и отклоняет отрицательный итог @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Общие шары стенда техника B не меняются: кейс идёт на собственной public-копии ' +
          '"AAT-REAL ECMTCM public" с меткой прогона и рейт-тегом "Rate X", расшаренной технику B ' +
          'с 3 uses; Y читается с плашки техника B.',
      },
    ],
  },
  share,
  /**
   * Учётные данные техника A; значения читаются только из окружения.
   * @returns Адрес стенда, email и пароль техника A.
   */
  readCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  routes: {
    onboarding: '/wp/onboarding',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка папки по имени по убыванию: засеянные "AAT-REAL …" стоят сразу за папками. */
    folderQuery: '?sortBy=name&sortDir=desc',
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    /** Порция списка папки ECU Profiles, которую запрашивает приложение. */
    folderList: /\/api\/ecuprofile\/list\//i,
    /**
     * Публикация профиля из DRAFT.
     * @param id Идентификатор профиля.
     * @returns Путь API.
     */
    buildPublish: (id: number): string => `/api/ECUProfile/${id}/Publish`,
    rateTag: /^\/api\/ECUProfile\/\d+\/RateTag$/,
  },
  texts: {
    logIn: 'Log in',
    accessNow: 'Access now',
    copy: 'Copy',
    publish: 'Publish',
    create: 'Create',
    ok: 'OK',
    confirm: 'Confirm',
    rateKey: 'Rate',
  },
  stepTitles: {
    publishFolder: /^\s*1\. Select folder to publish\s*$/i,
    publishConfirm: /^\s*2\. Confirm publishing\s*$/i,
  },
  /** Префикс test-id строки профиля в списке папки. */
  profileRowTestIdPrefix: 'ecu_profile_id_',
  /** Сколько порций списка догружать прокруткой в поисках строки. */
  maxListPortions: 10,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Сколько ждать новой порции строк после прокрутки. */
  listPortionTimeoutMs: 12_000,
  /** Сколько раз открывать папку заново, если строка не нашлась (оборванная порция). */
  folderOpenAttempts: 2,
  /** Прокрутка колёсиком над последней строкой ленивого списка. */
  lazyWheelPx: 2000,
  /** Одна попытка выбора портала (клик "Access now" или переход с транзитной страницы). */
  portalAttemptMs: 30_000,
  /** Выбор портала целиком: стенд под нагрузкой обрабатывает клик дольше минуты. */
  portalTimeoutMs: 180_000,
  /** Значение поля "Uses to add" шага 3. */
  usesToAdd: 2,
  /** Текст ошибки отрицательного итога. */
  errorText: 'Share status available uses cannot be less than 0',
  /** Красный цвет текста ошибки окна. */
  errorColor: 'rgb(255, 59, 85)',
  /** app-button игнорирует повторный клик быстрее этой задержки. */
  buttonClickDelayMs: 300,
  /**
   * Текст плашки техника с остатком uses.
   * @param uses Остаток uses.
   * @returns Шаблон текста ".uses-left" (в DOM есть ведущий пробел).
   */
  buildUsesLeftText: (uses: number): RegExp => new RegExp(`^\\s*${uses} uses left\\s*$`),
  /**
   * Пункты Expected results кейса; номер пункта входит в название шага проверки.
   * Пункт 4.2 приходит в тест из uiExpectedResults.json через фикстуру expectedResult.
   */
  expected: {
    error:
      '1.1 Рядом с "Submit" отображается красный текст "Share status available uses cannot be less than 0".',
    negativeTotal: '1.2 "Total uses" отображает отрицательное вычисленное значение.',
    rejected: '2.1 Модальное окно остаётся открытым, а остаток uses не изменяется.',
    validTotal: '3.1 "Total uses" отображает Y + 2, а текст ошибки исчезает.',
    closed: '4.1 Модальное окно закрывается.',
  },
};
