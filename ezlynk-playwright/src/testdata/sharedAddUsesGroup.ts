import { ECU_PROFILE_RESHARE_USES } from './ecuProfileReshareUses.js';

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

const CASE_ID = 'AA-900872-001';
const CAL_ID = ECU_PROFILE_RESHARE_USES.calId;

/**
 * Данные кейса AA-900872-001: "Add uses" на экране шары Cal ID F_SUPERDUTY_1112_67LCA техника B
 * увеличивает uses всей группы профилей рейт-тега "Unrated" на 3.
 */
export const SHARED_ADD_USES_GROUP = {
  caseId: CASE_ID,
  title: '"Add uses" на экране шары увеличивает значение uses для всей группы профилей рейт-тега',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'deviation',
        description:
          'Стенд: поле окна подписано "Uses to add" (в кейсе "Add uses:"). Окно профилей шары у техника A ' +
          'uses по профилям не показывает, поэтому 3.2 проверяется в списке Cal ID техника B ' +
          '("Uses left: N" у каждого профиля группы).',
      },
    ],
  },
  calId: CAL_ID,
  rateName: ECU_PROFILE_RESHARE_USES.rateName,
  /** Профили группы из Test Data. */
  caseProfiles: ECU_PROFILE_RESHARE_USES.caseProfiles,
  /** Добавляемое значение uses из Test Data. */
  usesToAdd: 3,
  addUsesText: 'Add uses',
  /** Заголовок окна (CSS выводит его прописными буквами). */
  modalTitle: /^\s*add uses\s*$/i,
  submitText: 'Submit',
  /**
   * Возвращает адрес стенда и учётные данные техника B из окружения.
   * @returns Адрес стенда, Email и пароль техника B.
   */
  get technicianB(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
    };
  },
  routes: {
    onboarding: '/wp/onboarding',
    /** Список Cal ID техника B с расшаренными ему профилями. */
    recipientCalIdList: `/wp/ecuProfile/list/public/${CAL_ID}?sortBy=name&sortDir=asc&owner=3&source=3`,
  },
  api: {
    buildCalIdShare: ECU_PROFILE_RESHARE_USES.api.buildCalIdShare,
    changeUses: '/api/ecuProfileSharing/uses/change',
    recipientCalIdList: `/api/ECUProfile/list/public/${CAL_ID}`,
  },
  loadTimeoutMs: 60_000,
  /** Таймаут теста: две сессии, чтение дерева шары и перезагрузка списка техника B. */
  testTimeoutMs: 300_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened: '1.1 Открывается модальное окно "Add uses".',
    rowIncreased: '3.1 Отображаемое значение uses для всей группы профилей увеличилось на 3.',
    profilesUpdated: '3.2 В каждом профиле группы отображается обновлённое значение.',
  },
};
