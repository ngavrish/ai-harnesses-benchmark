import { test, type Locator } from '@playwright/test';
import { SHARED_RATE_SETTINGS_MODAL as data } from '../testdata/sharedRateSettingsModal.js';
import { SharedRateRowHoverPage } from './SharedRateRowHoverPage.js';

type SharedRateSettingsModalFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedRateSettingsModalFixtures.js').test>[2]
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

/** Модальное окно "RATE SETTINGS", открываемое иконкой редактирования строки рейт-тега экрана шары. */
export class SharedRateSettingsModalPage extends SharedRateRowHoverPage {
  /**
   * Находит хост-компонент окна "RATE SETTINGS" (отсоединяется от DOM при закрытии).
   * @returns Локатор компонента окна.
   */
  get rateSettingsHost(): Locator {
    return this.page.locator('app-rate-settings-modal');
  }

  /**
   * Находит видимое содержимое окна "RATE SETTINGS".
   * @returns Локатор содержимого окна.
   */
  get rateSettingsModal(): Locator {
    return this.rateSettingsHost.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна.
   * @returns Локатор заголовка.
   */
  get rateSettingsTitle(): Locator {
    return this.rateSettingsModal.locator('app-modal-title .title');
  }

  /**
   * Находит рейт-тег, описание которого редактируется в окне.
   * @returns Локатор названия рейт-тега в окне.
   */
  get rateSettingsRateName(): Locator {
    return this.rateSettingsModal.locator('app-pair.pair_rate app-rate-label-name');
  }

  /**
   * Находит поле описания рейт-тега.
   * @returns Локатор поля ввода описания.
   */
  get rateSettingsDescriptionInput(): Locator {
    return this.rateSettingsModal.locator('app-pair.pair_desc input[name="description"]');
  }

  /**
   * Находит кнопку Cancel окна.
   * @returns Локатор кнопки закрытия без сохранения.
   */
  get rateSettingsCancelButton(): Locator {
    return this.rateSettingsModal.locator('app-modal-footer app-button', {
      hasText: formatExactText(data.cancelText),
    });
  }

  /**
   * Читает описание рейт-тега в строке шары (полный текст из title при обрезке, иначе текст элемента).
   * @returns Описание рейт-тега владельца.
   */
  readRowRateDescription(): Promise<string> {
    return test.step(`Прочитать описание рейт-тега в строке шары [rate=${data.rateName}]`, () =>
      this.rateRow
        .locator('app-rate-label-description')
        .evaluate(
          (element) =>
            element.querySelector('[title]')?.getAttribute('title')?.trim() ||
            (element.textContent ?? '').trim(),
        ));
  }

  /**
   * Читает отображаемый заголовок окна с учётом CSS-преобразования регистра.
   * @returns Видимый текст заголовка.
   */
  readRateSettingsTitle(): Promise<string> {
    return test.step(`Прочитать отображаемый заголовок окна [окно=${data.modalTitle}]`, () =>
      this.rateSettingsTitle.evaluate((title) => (title as HTMLElement).innerText.trim()));
  }

  /**
   * Cleanup: закрывает окно "RATE SETTINGS" кнопкой Cancel без сохранения, если окно открыто.
   */
  async closeRateSettingsWithoutSaving(): Promise<void> {
    await test.step(`Закрыть окно без сохранения [окно=${data.modalTitle}, кнопка=${data.cancelText}]`, async () => {
      if (!(await this.rateSettingsHost.count())) return;
      await this.waitFor(this.rateSettingsCancelButton);
      await this.click(this.rateSettingsCancelButton);
      await this.waitFor(this.rateSettingsHost, 'detached');
    });
  }

  /**
   * Сценарий AA-900850-001: наведение на строку рейт-тега "Unrated" экрана шары F_SUPERDUTY_1112_67LCA
   * и нажатие иконки редактирования профиля открывают окно "RATE SETTINGS" для описания рейт-тега.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEditIconOpensRateSettings({
    sharedRateSettingsModalPage: page,
    expectedResult,
  }: SharedRateSettingsModalFixtures): Promise<void> {
    const expected21 = data.expected.rateSettings;
    await page.checkElementCount(page.rateRow, 1, expected21);
    await page.checkElementCount(page.rateSettingsHost, 0, expected21);
    const rowDescription = await page.readRowRateDescription();

    // Шаг 1: наведение курсора на строку рейт-тега "Unrated".
    await page.hover(page.rateRow);
    await page.checkEqual(
      await page.readRowHovered(),
      true,
      `строка рейт-тега ${data.rateName} в состоянии наведения`,
      expected21,
    );

    // Шаг 2: нажатие иконки редактирования профиля.
    await page.click(page.editIconButton);

    // 2.1: открывается окно "RATE SETTINGS" для изменения описания рейт-тега "Unrated".
    await page.checkVisibility(page.rateSettingsModal, expected21);
    await page.checkEqual(
      await page.readRateSettingsTitle(),
      data.modalTitle,
      'отображаемый заголовок модального окна',
      expected21,
    );
    await page.checkText(page.rateSettingsRateName, formatExactText(data.rateName), expected21);
    await page.checkVisibility(page.rateSettingsDescriptionInput, expected21);
    await page.checkValue(page.rateSettingsDescriptionInput, rowDescription, expected21);
    await page.checkEditable(page.rateSettingsDescriptionInput, {}, expectedResult);
  }
}
