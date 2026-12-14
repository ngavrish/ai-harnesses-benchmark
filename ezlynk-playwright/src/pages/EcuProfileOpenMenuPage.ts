import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_OPEN_MENU as data } from '../testdata/ecuProfileOpenMenu.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type OpenMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOpenMenuFixtures.js').test>[2]
>[0];

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Пустой ECU Editor: кнопка "Open ECU Profile" и её дропдаун со способами открытия профиля. */
export class EcuProfileOpenMenuPage extends EcuProfileBinaryDownloadPage {
  /**
   * Находит кнопку "Open ECU Profile" пустого ECU Editor.
   * @returns Локатор кнопки меню открытия профиля.
   */
  get openMenuButton(): Locator {
    return this.page
      .locator('app-ecu-editor-menu app-button-icon')
      .filter({ hasText: data.openMenuButtonText });
  }

  /**
   * Находит дропдаун меню "Open ECU Profile"; закрытый дропдаун удаляется из DOM.
   * @returns Локатор контейнера дропдауна.
   */
  get menuDropdown(): Locator {
    return this.page.locator('app-ecu-editor-menu .dropdown-container');
  }

  /**
   * Находит подписи пунктов дропдауна "Open ECU Profile".
   * @returns Локатор подписей всех пунктов.
   */
  get menuOptionTitles(): Locator {
    return this.menuDropdown.locator('app-context-menu-item .title');
  }

  /**
   * Находит плейсхолдер пустого ECU Editor.
   * @returns Локатор текста приглашения загрузить или открыть ECU-профиль.
   */
  get editorPlaceholder(): Locator {
    return this.page.locator('.ecu-editor-container .map-invite-container p.invite');
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун (Escape не закрывает).
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Выполняет Preconditions: вход техником A и пустой ECU Editor с плейсхолдером.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.editor);
    await test.step(`Дождаться пустого ECU Editor [путь=${data.routes.editor}]`, () =>
      this.editorPlaceholder.waitFor({ timeout: data.loadTimeoutMs }));
    await this.checkText(this.editorPlaceholder, data.placeholderText);
    await this.waitFor(this.openMenuButton);
    // Дропдаун до шага 1 закрыт: иначе проверка 1.1 не доказывала бы, что его открыл клик.
    await this.waitFor(this.menuDropdown, 'hidden');
  }

  /**
   * Нажимает кнопку "Open ECU Profile" пустого ECU Editor.
   * Отсутствие дропдауна не бросает ошибку здесь: его фиксирует проверка 1.1.
   */
  async openMenu(): Promise<void> {
    await this.click(this.openMenuButton);
  }

  /**
   * Читает видимые подписи пунктов открытого дропдауна (CSS не меняет их регистр).
   * @returns Названия пунктов по порядку.
   */
  async readOptions(): Promise<string[]> {
    return test.step(`Прочитать пункты дропдауна [локатор=${this.menuOptionTitles}]`, async () =>
      (await this.menuOptionTitles.allInnerTexts()).map((title) => title.trim()));
  }

  /**
   * Выполняет Cleanup: закрывает открытый дропдаун кликом по заголовку портала.
   */
  async closeMenu(): Promise<void> {
    if (!(await this.menuDropdown.isVisible())) return;
    await this.click(this.portalTitle);
    await test.step(`Дождаться закрытия дропдауна [локатор=${this.menuDropdown}]`, () =>
      this.menuDropdown.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }));
  }

  /**
   * Сценарий AA-900264-001: "Open ECU Profile" открывает дропдаун с пунктами
   * "Upload ECU Profile", "Select ECU Profile" и "View demo" (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOpenEcuProfileMenu({
    openMenuPage: page,
    expectedResult,
  }: OpenMenuFixtures): Promise<void> {
    // Шаг 1: нажать "Open ECU Profile".
    await page.openMenu();
    await page.checkVisibility(page.menuDropdown, expectedResult);
    await page.checkVisibility(
      data.optionNames.map((name) =>
        page.menuOptionTitles.filter({ hasText: formatExactText(name) }),
      ),
      expectedResult,
    );
    const options = await page.readOptions();
    await page.checkDeepEqual(
      options,
      data.optionNames,
      'пункты дропдауна "Open ECU Profile"',
      expectedResult,
    );
  }
}
