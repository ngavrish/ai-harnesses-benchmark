import { readRunTag } from './runData.js';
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

const CASE_ID = 'AA-900875-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Метка прогона в именах копий, которые создаёт тест. */
const VARIANT_LABEL = `+${readRunTag()}`;

/** Данные кейса AA-900875-001: "Delete shares" техника A отзывает у техника B профили и их копии. */
export const ECU_PROFILE_SHARE_DELETE = {
  caseId: CASE_ID,
  title: 'Удаление всех шар техника A технику B отзывает доступ техника B',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@exclusive'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому техник B регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900875-techb[-N]-<метка прогона>.',
      },
      {
        type: 'prep-substitution',
        description:
          'Профиля "AAT-REAL ECMTCM public" (id 38291) на стенде больше нет: если его нет в корне ' +
          'Cal ID, техник A создаёт его через 3dot → Copy профиля "AAT-REAL ECMTCM 1" и Publish.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  /**
   * Email техника B: {{MAIL_LOCAL}}+aa900875-techb[-N]-<метка прогона> на домене ящика IMAP.
   * @param attempt — Номер адреса, начиная с 1 (-N — запасные адреса).
   * @returns Адрес техника B.
   */
  buildRecipientEmail(attempt: number): string {
    const [local, domain] = readRequiredEnv('MAIL_IMAP_USER').split('@');
    const suffix = attempt > 1 ? `-${attempt}` : '';
    return `${local}+aa900875-techb${suffix}-${readRunTag()}@${domain}`;
  },
  /** Данные страницы "Fill in to complete the registration" техника B. */
  recipientForm: { name: 'AA-900875 tech B', phone: '+12025550875' },
  calId: CAL_ID,
  /**
   * Профиль техника A, который он расшаривает технику B (ищется по имени в корне Cal ID).
   * Если его на стенде нет, подготовка создаёт его копией шаблона и публикацией.
   */
  sharedProfile: { name: 'AAT-REAL ECMTCM public', templateName: 'AAT-REAL ECMTCM 1' },
  rateTag: 'Unrated',
  uses: 2,
  /** Копии расшаренного профиля, которые техник B создаёт в своей сессии. */
  copyNames: {
    public: `AA-900875 public copy ${VARIANT_LABEL}`,
    draft: `AA-900875 draft copy ${VARIANT_LABEL}`,
  },
  menu: { copy: 'Copy', publish: 'Publish', delete: 'Delete' },
  publishConfirmStepTitle: /^\s*2\. Confirm publishing\s*$/i,
  deleteSharesModalTitle: /^\s*delete shares\s*$/i,
  deleteItemModalTitle: /^\s*delete 1 item\s*$/i,
  routes: {
    customers: '/wp/customers',
    onboarding: '/wp/onboarding',
    /**
     * Формирует путь корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь страницы.
     */
    buildRoot: (kind: 'public' | 'draft'): string => `/wp/ecuProfile/list/${kind}/${CAL_ID}`,
    /**
     * Формирует путь вкладки "INFO" профиля корневой папки Cal ID.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @param id — Идентификатор профиля.
     * @returns Путь страницы.
     */
    buildInfo: (kind: 'public' | 'draft', id: number): string =>
      `/wp/ecuProfile/list/${kind}/${CAL_ID}/profile/${id}/info`,
  },
  api: {
    copyName: '/api/ECUProfile/CopyName',
    copyProfile: '/api/ECUProfile/Drafts',
    /** Окончание пути публикации: POST /api/ECUProfile/<id>/Publish. */
    publishSuffix: '/Publish',
    deleteProfile: '/api/ecuProfileItems/delete',
    /**
     * Формирует путь списка корневой папки Cal ID на вкладке PUBLIC или DRAFT.
     * @param kind — Вкладка раздела "ECU Profiles".
     * @returns Путь запроса.
     */
    buildList: (kind: 'public' | 'draft'): string => `/api/ECUProfile/list/${kind}/${CAL_ID}`,
  },
  /** Параметры списка корня Cal ID, с которыми его запрашивает страница (сортировка и фильтры). */
  listQuery: { sortBy: 'name', sortDir: 'asc', owner: 3, source: 3 },
  /** Копирование профиля на стенде бывает дольше тайм-аута приложения ("REQUEST NOT COMPLETED"). */
  copyTimeoutMs: 180_000,
  copyPollIntervalsMs: [3_000, 5_000, 10_000],
  operationTimeoutMs: 120_000,
  /** Ожидание запроса публикации после нажатия "Publish"; без него нажатие повторяется. */
  publishRequestWaitMs: 10_000,
  /** Попытки публикации копии, если стенд потерял публикацию и копия осталась на вкладке DRAFT. */
  publishAttempts: 2,
  /** Таймаут теста с учётом регистрации техника B, письма подтверждения и копирования профилей. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modal: '1.1 Открывается модальное окно "DELETE SHARES".',
    deleted: '2.1 Шара удалена; запись техника B исчезла из "SHARED BY ME" техника A.',
    revoked:
      '3.1 Технику B больше недоступны все ECU-профили, расшаренные техником A, и их копии (публичные и черновые).',
  },
};
