import { test, type Locator } from '@playwright/test';
import { SHARING_TAB_UNSHARE_BUTTON as data } from '../testdata/sharingTabUnshareButton.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type SharingTabUnshareButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/sharingTabUnshareButtonFixtures.js').test>[2]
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

/**
 * Вкладка "TECH-TO-TECH SHARING" профиля "AAT-REAL ECMTCM 1" техника A: кнопка "Unshare"
 * в записи техника B (AA-900886-001). Кнопка не нажимается — данные шары не меняются.
 */
export class SharingTabUnshareButtonPage extends EcuProfileBinaryDownloadPage {
  /**
   * Находит активную вкладку страницы профиля.
   * @returns Локатор активной вкладки.
   */
  get profileActiveTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит запись техника B на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор строки расшаривания для техника B.
   */
  get recipientRow(): Locator {
    return this.page.locator('app-ecu-profile-sharing app-list-item.share-row').filter({
      has: this.page.locator('.company-name', { hasText: formatExactText(data.recipientName) }),
    });
  }

  /**
   * Находит кнопку "Unshare" в записи техника B.
   * @returns Локатор кнопки-ссылки ячейки отмены шары.
   */
  get unshareButton(): Locator {
    return this.recipientRow.locator('app-list-cell.unshare-button > div.g-button-link');
  }

  /**
   * Выполняет Preconditions: вход техником A, открытие вкладки "TECH-TO-TECH SHARING"
   * профиля кейса, проверка активной вкладки и принадлежности страницы профилю "AAT-REAL ECMTCM 1".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(
      `/wp/ecuProfile/list/public/${data.calId}/profile/${data.profileId}/sharing`,
    );
    await this.checkText(this.profileActiveTab, data.sharingTab);
    await this.checkTitle(this.page, new RegExp(`^${formatRegExpLiteral(data.profileName)} - `));
  }

  /**
   * Находит запись техника B на вкладке и ждёт её отображения; курсор уводится со страницы,
   * чтобы кнопка проверялась без наведения на строку.
   */
  async findRecipientRow(): Promise<void> {
    await this.waitFor(this.recipientRow.first());
    // Preconditions: профиль расшарен технику B ровно одной записью.
    await this.checkElementCount(this.recipientRow, 1);
    await test.step(`Навести курсор вне строки [локатор=${this.recipientRow}, x=${0}, y=${0}]`, () =>
      this.page.mouse.move(0, 0));
  }

  /**
   * Проверяет пробным нажатием (без реального клика), что кнопка принимает нажатие:
   * видима, стабильна, включена и не перекрыта другим элементом.
   * @returns Пустая строка, если пробное нажатие прошло проверки Playwright, иначе текст ошибки.
   */
  readUnshareButtonClickError(): Promise<string> {
    return test.step(`Прочитать готовность кнопки к нажатию [локатор=${this.unshareButton}]`, async () => {
      try {
        await this.unshareButton.click({ trial: true, timeout: data.clickableTimeoutMs });
        return '';
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    });
  }

  /**
   * Читает вычисленную прозрачность кнопки "Unshare" (0 — кнопка скрыта до наведения).
   * @returns Значение CSS opacity.
   */
  readUnshareButtonOpacity(): Promise<number> {
    return test.step(`Прочитать прозрачность кнопки [локатор=${this.unshareButton}]`, async () =>
      Number(await this.unshareButton.evaluate((element) => getComputedStyle(element).opacity)));
  }

  /**
   * Сценарий AA-900886-001: запись "AAT-ECU Tech B" на вкладке "TECH-TO-TECH SHARING" профиля
   * "AAT-REAL ECMTCM 1" → кнопка "Unshare". Кнопка не нажимается: отзыв шары покрывает AA-900887.
   * @param fixtures Подготовленная вкладка кейса и текст ожидаемого результата.
   */
  static async checkUnshareButton({
    sharingTabUnshareButtonPage: page,
    expectedResult,
  }: SharingTabUnshareButtonFixtures): Promise<void> {
    // Шаг 1: запись техника B на вкладке "TECH-TO-TECH SHARING".
    await page.findRecipientRow();

    // 1.1: в записи техника B доступна кнопка "Unshare".
    await page.checkElementCount(page.unshareButton, 1, expectedResult);
    await page.checkVisibility(page.unshareButton, expectedResult);
    await page.checkEqual(
      (await page.readUnshareButtonOpacity()) > 0,
      true,
      '1.1 Кнопка Unshare видна без наведения (opacity > 0)',
      expectedResult,
    );
    // "Доступна" — нет признаков блокировки ни в классах (включая модификаторы вида _disabled),
    // ни в атрибутах disabled / aria-disabled.
    await page.checkClass(
      page.unshareButton,
      /^(?!.*disabled)(?:.*\s)?g-button-link(?:\s|$)/,
      expectedResult,
    );
    await page.checkAttribute(
      page.unshareButton,
      'aria-disabled',
      'true',
      { not: true },
      expectedResult,
    );
    await page.checkAttribute(page.unshareButton, 'disabled', /.*/, { not: true }, expectedResult);
    await page.checkEqual(
      await page.readUnshareButtonClickError(),
      '',
      '1.1 Кнопка Unshare принимает нажатие',
      expectedResult,
    );
    await page.checkText(page.unshareButton, formatExactText(data.unshareText), expectedResult);
  }
}
