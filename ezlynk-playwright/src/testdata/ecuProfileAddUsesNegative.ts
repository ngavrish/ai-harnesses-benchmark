import type { AddUsesShareData } from '../pages/EcuProfileAddUsesModalPage.js';
import { ECU_PROFILE_ADD_USES_MODAL } from './ecuProfileAddUsesModal.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-900360-001';

/** Подготовка шары кейса: своя public-копия с рейт-тегом, который не использует ни один тест. */
const share: AddUsesShareData = {
  ...ECU_PROFILE_ADD_USES_MODAL,
  /** Собственная public-копия кейса; стартовая страница — окно "Add uses" на её вкладке шаринга. */
  profileName: createRunName('AA-900360-001 add uses'),
  /** Рейт-тег копии: у техника B по нему обнуляется и потом восстанавливается остаток uses. */
  rateTag: 'Rate X',
  /** "Add uses:" при создании шары — исходный остаток Y техника B. */
  sharedUses: 3,
};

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
          'с 3 uses (Y = 3).',
      },
    ],
  },
  share,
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
