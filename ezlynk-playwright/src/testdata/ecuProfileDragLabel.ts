const CASE_ID = 'AA-900576-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900576-001: метка перетаскивания показывает имя одного элемента или количество нескольких. */
export const ECU_PROFILE_DRAG_LABEL = {
  caseId: CASE_ID,
  title: 'Метка перетаскивания показывает имя одного элемента или количество нескольких',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Собственный профиль техника A (Test Data, общие данные стенда — не изменяются). */
  profileName: 'AAT-REAL pub 5',
  /** Собственная папка техника A (Test Data, общие данные стенда — не изменяются). */
  folderName: 'AAT-REAL Target folder',
  /** Метка при перетаскивании одного элемента — его имя. */
  singleLabel: /^\s*AAT-REAL pub 5\s*$/,
  /** Метка при перетаскивании двух выбранных элементов — "X items", X = 2. */
  multipleLabel: /^\s*2 items\s*$/i,
  multipleSelected: /^\s*2 items selected/i,
  noneSelected: /^\s*0 items selected/i,
  /** Сдвиг указателя после нажатия, чтобы перетаскивание началось (порог CDK — 5 px). */
  dragStartOffsetPx: 15,
  dragSteps: 5,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singleLabel: '1.1 В метке перетаскивания отображается имя "AAT-REAL pub 5".',
    multipleLabel:
      '4.1 В метке перетаскивания отображается "2 items" — количество перетаскиваемых элементов (X = 2).',
  },
};
