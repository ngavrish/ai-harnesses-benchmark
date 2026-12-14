import { createRunEmail } from './runData.w5.js';
const CASE_ID = 'AA-900835-001';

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
 * Строит Email техника кейса: plus-адрес ящика IMAP с меткой aa900835-r<повтор>[-N] и меткой прогона.
 * Повтор (repeatEachIndex + retry * 100) отделяет логины повторов одного воркера. Суффикс -N (с 2) —
 * запасные адреса, если прежний остался в непригодном состоянии.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  return createRunEmail(`aa900835-r${repeat}${attempt > 1 ? `-${attempt}` : ''}`);
}

/** Данные кейса AA-900835-001: плейсхолдер пустого списка "SHARED BY ME". */
export const SHARED_BY_ME_EMPTY = {
  caseId: CASE_ID,
  title: 'Пустой список "SHARED BY ME" показывает плейсхолдер об отсутствии шар',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник кейса регистрируется и ' +
          'подтверждается на адресе MAIL_IMAP_USER с меткой +aa900835-r<повтор>[-N]-<метка прогона>.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Таймаут теста: регистрация техника, письмо подтверждения и регистрационная форма. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц портала техника. */
  pageLoadTimeoutMs: 60_000,
  form: {
    name: 'AA-900835 tech',
    phone: '+12025550835',
  },
  menuItem: 'Sharing To Techs',
  routes: {
    sharedByMe: '/wp/sharing/byme',
  },
  sharedByMeListRequest: { path: '/api/ecuProfileSharing/shareGroups/byme', method: 'GET' },
  texts: {
    placeholderTitle: "You haven't shared any ECU Profiles yet",
    placeholderMessage: 'To start sharing, click New share.',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholder:
      '1.1 Отображается плейсхолдер "You haven\'t shared any ECU Profiles yet" с подсказкой "To start sharing, click New share."',
  },
};
