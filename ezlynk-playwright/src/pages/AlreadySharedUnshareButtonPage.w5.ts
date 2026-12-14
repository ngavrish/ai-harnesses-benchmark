import { test, type Locator } from '@playwright/test';
import { ALREADY_SHARED_UNSHARE_BUTTON as data } from '../testdata/alreadySharedUnshareButton.js';
import { SharedCalIdProfilesLinkPage } from './SharedCalIdProfilesLinkPage.w5.js';

type AlreadySharedUnshareButtonFixtures = Parameters<
  Parameters<typeof import('../testdata/alreadySharedUnshareButtonFixtures.w5.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник A (AA-900883-001): окно "MY SHARED ECU PROFILES" записи Cal ID F_SUPERDUTY_1112_67LCA техника B,
 * запись профиля "AAT-REAL ECMTCM 1" в секции "ALREADY SHARED" и её кнопка "Unshare".
 * Только UI: окно открывается нажатием "[N] profiles", запись и кнопка проверяются на экране;
 * ответы стенда читаются лишь из запросов, которые отправило само приложение.
 */
export class AlreadySharedUnshareButtonPage extends SharedCalIdProfilesLinkPage {
  /**
   * Находит запись профиля кейса в секции "ALREADY SHARED" по точному названию.
   * @returns Локатор строки профиля.
   */
  get profileRow(): Locator {
    return this.findSection('_shared').locator(
      `li._ecu-profile[title="${data.profileName.replace(/"/g, '\\"')}"]`,
    );
  }

  /**
   * Находит кнопку шаринга в записи профиля (в "ALREADY SHARED" — "Unshare").
   * @returns Локатор кнопки.
   */
  get unshareButton(): Locator {
    return this.profileRow.locator('.share-ecu-profiles-and-folders-tree__share-button');
  }

  /** Шаг 1: находит запись профиля в секции "ALREADY SHARED" и прокручивает к ней. */
  async findProfileRow(): Promise<void> {
    await test.step(`Дождаться записи профиля в ALREADY SHARED [профиль=${data.profileName}]`, async () => {
      // Строки рисуются по мере попадания в видимую область: сначала ждём строку в DOM.
      await this.profileRow.first().waitFor({ state: 'attached', timeout: data.loadTimeoutMs });
      await this.profileRow.first().scrollIntoViewIfNeeded({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900883-001: запись "AAT-REAL ECMTCM 1" в "ALREADY SHARED" и кнопка "Unshare".
   * @param fixtures Подготовленная страница техника A и текст ожидаемого результата.
   */
  static async checkUnshareButton({
    alreadySharedUnshareButtonPage: page,
    expectedResult,
  }: AlreadySharedUnshareButtonFixtures): Promise<void> {
    // Preconditions: стартовая страница — окно "MY SHARED ECU PROFILES".
    await page.openProfilesWindow();
    // Шаг 1: запись профиля "AAT-REAL ECMTCM 1" в секции "ALREADY SHARED".
    await page.findProfileRow();

    // 1.1: в записи профиля доступна кнопка "Unshare".
    await page.checkElementCount(page.profileRow, 1, expectedResult);
    await page.checkElementCount(page.unshareButton, 1, expectedResult);
    await page.checkVisibility(page.unshareButton, expectedResult);
    // Кнопка — div со ссылочным стилем: доступность проверяется по классу и атрибутам.
    await page.checkClass(
      page.unshareButton,
      /^(?!.*\bdisabled\b).*\b_to-unshare\b/,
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
    await page.checkText(
      page.unshareButton,
      formatExactText(data.unshareButtonText),
      expectedResult,
    );
  }
}
