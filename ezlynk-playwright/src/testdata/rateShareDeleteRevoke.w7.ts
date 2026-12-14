import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900881-001';

/**
 * Данные кейса AA-900881-001: "Delete share" рейт-тега "Unrated" Cal ID F_SUPERDUTY_1112_67LCA в записи
 * техника B отзывает у техника B профили этого рейт-тега и их копии.
 */
export const RATE_SHARE_DELETE_REVOKE = {
  caseId: CASE_ID,
  title:
    'Удаление шары выбранных Cal ID и рейт-тега отзывает доступ техника B к профилям этого рейт-тега @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'customer-decision',
        description:
          '07.12.2026: верно поведение стенда. После "Delete share" строка рейт-тега "Unrated" остаётся в ' +
          'списке всех рейт-тегов с текстом "No profiles"; 2.1 проверяет удаление шары по этой строке и ' +
          'по дереву шары (ни одного прежнего профиля).',
      },
      {
        type: 'prep-substitution',
        description:
          'Стенд сохраняет копию через "Copy" на вкладке DRAFT, поэтому public-копия техника B создаётся ' +
          'через "Copy" и затем "Publish" в корень Cal ID. Имена копий содержат метку прогона.',
      },
      {
        type: 'prep-substitution',
        description:
          'Шара "Unrated" общая: кроме профилей Test Data в ней профили других кейсов; все они ' +
          'запоминаются до удаления и пересоздаются в Cleanup. Профили на стенде сейчас только у "Unrated".',
      },
    ],
  },
  /** Расшаренный профиль, копии которого создаёт техник B. */
  sharedProfile: { name: 'AAT-REAL ECMTCM public' },
  /** Копии "AAT-REAL ECMTCM public", которые техник B создаёт в своей сессии. */
  copyNames: {
    public: createRunName('AA-900881 public copy'),
    draft: createRunName('AA-900881 draft copy'),
  },
  /** Текст ячейки числа профилей рейт-тега без шары. */
  noProfilesText: /^\s*No profiles\s*$/,
  /** Текст ячейки числа профилей рейт-тега с шарой. */
  profilesCountText: /^\s*\d+ profiles?\s*$/,
  /** Наибольшее число страниц дерева "3. SELECT PROFILES", которые подгружаются прокруткой. */
  treePageLimit: 20,
  /** Ожидание следующей страницы дерева после прокрутки; без ответа дерево считается загруженным. */
  treePageWaitMs: 10_000,
  /** Сколько прокруток дерева подряд без новой страницы означает, что дерево загружено целиком. */
  treeScrollMissLimit: 3,
  /** Шаг прокрутки дерева колесом мыши, px. */
  treeWheelStepPx: 2_000,
  /** Размер порции уровня дерева окна "My shared ECU profiles". */
  modalPortionSize: 30,
  /** Сортировка корневой папки Cal ID техника B: по имени по убыванию, "AAT-REAL …" сразу за папками. */
  sortedRootQuery: '?sortBy=name&sortDir=desc',
  /** Наибольшее число порций списка папки (по 15 строк), которые догружаются прокруткой. */
  listPortionLimit: 20,
  /** Сколько раз прокручивать список, если следующая порция не пришла. */
  listScrollAttempts: 3,
  /** Ожидание новой порции строк после прокрутки списка. */
  listPortionWaitMs: 10_000,
  /** Шаг прокрутки списка колесом мыши, px. */
  listWheelPx: 2_000,
  /** Попытки пересоздать шару в Cleanup, если стенд сорвал проход визарда "NEW SHARE". */
  restoreAttempts: 2,
  /** Таймаут теста: две сессии, копирование и публикация копий, пересоздание шары. */
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modal: '1.1 Открывается модальное окно "DELETE SHARE".',
    deleted:
      '2.1 Шара удалена; запись выбранного рейт-тега исчезла из списка техника A (по решению заказчика от 07.12.2026 — как на стенде: строка рейт-тега показывает "No profiles").',
    revoked:
      '3.1 Технику B больше недоступны все ECU-профили выбранных Cal ID и рейт-тега, расшаренные техником A, и их копии (публичные и черновые).',
  },
};
