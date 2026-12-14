import { test, type Locator } from '@playwright/test';
import { SHARED_RATE_ROW_HOVER as data } from '../testdata/sharedRateRowHover.js';
import { CalIdShareScreenPage } from './CalIdShareScreenPage.js';

type SharedRateRowHoverFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedRateRowHoverFixtures.js').test>[2]
>[0];

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/** Строка рейт-тега на экране отдельной шары Cal ID ("SHARED BY ME" → запись техника B → Cal ID). */
export class SharedRateRowHoverPage extends CalIdShareScreenPage {
  /**
   * Находит строку рейт-тега кейса по названию рейт-тега.
   * @returns Локатор строки таблицы шары.
   */
  get rateRow(): Locator {
    return this.shareRateRows.filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.rateName) }),
    });
  }

  /**
   * Находит кнопку удаления шары в строке рейт-тега.
   * @returns Локатор кнопки "Delete share".
   */
  get deleteShareButton(): Locator {
    return this.rateRow.locator('.delete-shares-link');
  }

  /**
   * Находит иконку редактирования в строке рейт-тега.
   * @returns Локатор кнопки-иконки редактирования.
   */
  get editIconButton(): Locator {
    return this.rateRow.locator('app-button-icon.edit-rate-button');
  }

  /**
   * Ждёт строку рейт-тега кейса на экране шары; её отсутствие — невыполненное предусловие.
   */
  async waitForRateRow(): Promise<void> {
    await test.step(`Дождаться строки рейт-тега на экране шары [rate=${data.rateName}]`, () =>
      this.rateRow.waitFor({ timeout: data.loadTimeoutMs }));
  }

  /**
   * Читает, находится ли указатель над строкой рейт-тега (CSS-состояние :hover).
   * @returns true, если строка в состоянии наведения.
   */
  readRowHovered(): Promise<boolean> {
    return test.step(`Прочитать состояние наведения строки [rate=${data.rateName}]`, () =>
      this.rateRow.evaluate((row) => row.matches(':hover')));
  }

  /**
   * Сценарий AA-900849-001: наведение курсора на строку рейт-тега "Unrated" экрана шары
   * F_SUPERDUTY_1112_67LCA — в строке видны "Delete share" и иконка редактирования профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRateRowHoverButtons({
    sharedRateRowHoverPage: page,
    expectedResult,
  }: SharedRateRowHoverFixtures): Promise<void> {
    const expected11 = data.expected.deleteShare;
    const expected12 = data.expected.editIcon;
    await page.checkElementCount(page.rateRow, 1, expected11);

    // Шаг 1: наведение курсора на строку рейт-тега "Unrated".
    await page.hover(page.rateRow);

    // 1.1: в строке (в состоянии наведения) отображается кнопка удаления шары "Delete share".
    await page.checkEqual(
      await page.readRowHovered(),
      true,
      `строка рейт-тега ${data.rateName} в состоянии наведения`,
      expected11,
    );
    await page.checkVisibility(page.deleteShareButton, expected11);
    await page.checkText(page.deleteShareButton, formatExactText(data.deleteShareText), expected11);

    // 1.2: в строке (в состоянии наведения) отображается иконка редактирования профиля.
    await page.checkEqual(
      await page.readRowHovered(),
      true,
      `строка рейт-тега ${data.rateName} осталась в состоянии наведения`,
      expected12,
    );
    await page.checkVisibility(page.editIconButton, expected12);
    await page.checkAttribute(
      page.editIconButton.locator('img'),
      'src',
      new RegExp(`${formatRegExpLiteral(data.editIconFile)}$`),
      {},
      expectedResult,
    );
  }
}
