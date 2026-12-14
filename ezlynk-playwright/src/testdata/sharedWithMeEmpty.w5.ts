import { createRunEmail } from './runData.w5.js';
const CASE_ID = 'AA-900839-001';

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
 * Строит Email техника кейса: plus-адрес ящика IMAP с меткой aa900839-r<повтор>[-N] и меткой прогона.
 * Повтор (repeatEachIndex + retry * 100) отделяет логины повторов одного воркера. Суффикс -N (с 2) —
 * запасные адреса, если прежний остался в непригодном состоянии.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес техника кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  return createRunEmail(`aa900839-r${repeat}${attempt > 1 ? `-${attempt}` : ''}`);
}

/** Данные кейса AA-900839-001: плейсхолдер пустого списка "SHARED WITH ME". */
export const SHARED_WITH_ME_EMPTY = {
  caseId: CASE_ID,
  title: 'Пустой список "SHARED WITH ME" показывает плейсхолдер об отсутствии шар',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Технику A расшарен профиль от Tech B, поэтому кейс выполняется на новом подтверждённом технике ' +
          '(адрес MAIL_IMAP_USER с меткой +aa900839-r<повтор>[-N]-<метка прогона>), которому никто не расшарил профили.',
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
    name: 'AA-900839 tech',
    phone: '+12025550839',
  },
  menuItem: 'Sharing To Techs',
  routes: {
    sharedByMe: '/wp/sharing/byme',
    sharedWithMe: '/wp/sharing/withme',
  },
  sharedWithMeListRequest: { path: '/api/ecuProfileSharing/shareGroups/withme', method: 'GET' },
  texts: {
    placeholderTitle: "You don't have any ECU Profiles shared with you",
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    placeholder: '1.1 Отображается плейсхолдер "You don\'t have any ECU Profiles shared with you"',
  },
};
