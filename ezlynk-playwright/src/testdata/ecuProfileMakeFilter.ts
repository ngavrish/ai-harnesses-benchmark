const CASE_ID = 'AA-900255-001';

/** Пункт фильтра "Vehicle make": подпись чекбокса, параметр запроса и марки записей API. */
export type MakeOption = {
  /** Подпись чекбокса в дропдауне "Vehicle make". */
  label: string;
  /** Параметр запроса списка Cal ID, который включает чекбокс (`ford=true`). */
  param: string;
  /** Значения value.make.name записей списка Cal ID, которые относятся к пункту. */
  apiMakes: string[];
  /** Cal ID из данных кейса, который должен относиться к пункту. */
  calId: string;
};

/** Данные кейса AA-900255-001: фильтр "Vehicle make" вкладок "PUBLIC (N)" и "DRAFT (M)". */
export const ECU_PROFILE_MAKE_FILTER = {
  caseId: CASE_ID,
  title: 'Фильтр "Vehicle make" оставляет папки Cal ID выбранных производителей',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Подпись контрола фильтра над таблицей Cal ID. */
  controlText: 'Vehicle make',
  /** Первый производитель — "Ford" (Cal ID F_SUPERDUTY_1112_67LCA). */
  firstMake: {
    label: 'Ford',
    param: 'ford',
    apiMakes: ['Ford'],
    calId: 'F_SUPERDUTY_1112_67LCA',
  } satisfies MakeOption,
  /** Производитель Cal ID R672350BCA: в API марка "Ram", в фильтре пункт "Dodge/Ram". */
  secondMake: {
    label: 'Dodge/Ram',
    param: 'dodgeRam',
    apiMakes: ['Dodge', 'Ram'],
    calId: 'R672350BCA',
  } satisfies MakeOption,
  /** Размер порции при чтении полного списка Cal ID через API в подготовке. */
  apiPageSize: 100,
  /** Параметры сортировки списка Cal ID по умолчанию. */
  listQuery: 'sortBy=calid&sortDir=asc',
  loadTimeoutMs: 60000,
  /** Подготовка читает 2×475 записей, шаги прокручивают до 214 строк трижды. */
  testTimeoutMs: 300000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownOpened: '1.1 Открывается дропдаун с чекбоксами производителей машин.',
    firstMakeOnly: '2.1 Таблица содержит только папки Cal ID первого выбранного производителя.',
    bothMakesOnly: '3.1 Таблица содержит только папки Cal ID двух выбранных производителей.',
    draftBothMakesOnly:
      '4.1 На вкладке "DRAFT (M)" таблица также содержит только папки Cal ID выбранных производителей.',
  },
};
