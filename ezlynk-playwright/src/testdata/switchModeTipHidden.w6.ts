import { createRunEmail } from './runData.w5.js';
const CASE_ID = 'AA-900082-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email техника кейса: plus-адрес ящика IMAP с меткой aa900082-r<повтор>[-N] и меткой прогона.
 * Повтор (repeatEachIndex + retry * 100) отделяет логины повторов одного воркера: у логина прошлого повтора
 * подсказка уже скрыта. Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  return createRunEmail(`aa900082-r${repeat}${attempt > 1 ? `-${attempt}` : ''}`);
}

/** Данные кейса AA-900082-001: подсказка переключения порталов обновляет IsSwitchModeTipHidden. */
export const SWITCH_MODE_TIP_HIDDEN = {
  caseId: CASE_ID,
  title: 'Подсказка переключения порталов закрывается "Got it!" и обновляет IsSwitchModeTipHidden',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Техник кейса — новый логин на адресе MAIL_IMAP_USER с меткой +aa900082-r<повтор>[-N]-<метка прогона>: ' +
          'у нового логина IsSwitchModeTipHidden = 0, вернуть флаг в 0 через веб нельзя.',
      },
      {
        type: 'db-substitution',
        description:
          'Значение [dbo].[UserData].IsSwitchModeTipHidden читается из ответа ' +
          'GET /api/web-application/operation/switch-mode-tip (state), который приложение отправляет ' +
          'при повторном открытии страницы портала; прямого доступа к БД нет.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения, регистрационная форма и повторный вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц портала и страницы входа. */
  pageLoadTimeoutMs: 60_000,
  routes: {
    login: '/account/login',
  },
  form: {
    name: 'AA-900082 tech',
    phone: '+12025550182',
  },
  tipStateRequest: { path: '/api/web-application/operation/switch-mode-tip', method: 'GET' },
  hideTipRequest: { path: '/api/web-application/operation/switch-mode-tip/hide', method: 'POST' },
  texts: {
    tip: 'You can switch between applications here.',
    gotIt: 'Got it!',
  },
  /** Иконка кнопки 9dot. */
  nineDotIcon: /\/9-dot\.svg$/,
  /** Класс стрелки тултипа: стрелка сверху справа, к кнопке над тултипом. */
  tipArrowClass: /\btriangle-top_right\b/,
  /** Допустимый зазор (px) между нижним краем кнопки 9dot и верхним краем тултипа. */
  tipGapPx: 16,
  /** Значения IsSwitchModeTipHidden: до "Got it!" и после. */
  flag: { shown: 0, hidden: 1 },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    tipShown:
      '3.1 Авторизованному технику отображается тултип "You can switch between applications here.".',
    tipPointsTo9dot: '3.2 Тултип указывает на кнопку с иконкой 9dot в верхнем меню.',
    tipClosed: '4.1 Тултип закрывается.',
    flagSet: '5.1 В [dbo].[UserData] значение "IsSwitchModeTipHidden" для логина техника равно 1.',
  },
};
