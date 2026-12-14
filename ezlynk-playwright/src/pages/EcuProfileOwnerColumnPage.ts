import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_OWNER_COLUMN as data } from '../testdata/ecuProfileOwnerColumn.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';

type OwnerColumnFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOwnerColumnFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Список PUBLIC папки Cal ID F_SUPERDUTY_1112_67LCA: столбец "Owner" кейса AA-900278-001. */
export class EcuProfileOwnerColumnPage extends EcuProfileCanCommandPage {
  /**
   * Находит ячейки заголовка таблицы профилей.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-row app-table-header-cell');
  }

  /**
   * Находит ячейку строки профиля в столбце с заданным индексом заголовка.
   * @param name Имя ECU-профиля.
   * @param columnIndex Индекс столбца "Owner" в заголовке.
   * @returns Локатор блока владельца в ячейке.
   */
  getOwnerCell(name: string, columnIndex: number): Locator {
    return this.getProfileRow(name)
      .locator('app-table-body-cell')
      .nth(columnIndex)
      .locator('app-ecu-profile-owner');
  }

  /**
   * Находит название компании владельца в ячейке "Owner".
   * @param name Имя ECU-профиля.
   * @param columnIndex Индекс столбца "Owner".
   * @returns Локатор названия компании.
   */
  getOwnerCompany(name: string, columnIndex: number): Locator {
    return this.getOwnerCell(name, columnIndex).locator('.overflow-ellipsis');
  }

  /**
   * Находит строку "Uses left" под названием компании в ячейке "Owner".
   * @param name Имя ECU-профиля.
   * @param columnIndex Индекс столбца "Owner".
   * @returns Локатор строки "Uses left".
   */
  getUsesLeft(name: string, columnIndex: number): Locator {
    return this.getOwnerCell(name, columnIndex).locator('.uses-left');
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Читает индекс столбца "Owner" по подписям заголовка таблицы.
   * @returns Индекс столбца "Owner".
   */
  async readOwnerColumnIndex(): Promise<number> {
    await this.waitForSlowElement(
      this.headerCells.filter({ hasText: formatExactText(data.ownerColumn) }),
    );
    const labels = (await this.headerCells.allInnerTexts()).map((text) => text.trim());
    const index = labels.indexOf(data.ownerColumn);
    if (index < 0)
      throw new Error(`Нет столбца ${data.ownerColumn} в заголовке: ${labels.join(', ')}`);
    return index;
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие папки Cal ID раздела PUBLIC
   * с обоими профилями кейса в списке.
   */
  async prepareOwnerColumnCase(): Promise<void> {
    await this.logIn();
    await this.openFolder('public');
    await this.waitForSlowElement(this.getProfileRow(data.ownProfileName));
    await this.waitForSlowElement(this.getProfileRow(data.sharedProfileName));
  }

  /**
   * Сценарий AA-900278-001: компания владельца в столбце "Owner" и "Uses left" расшаренного профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerColumn({
    ownerColumnPage: page,
    expectedResult,
  }: OwnerColumnFixtures): Promise<void> {
    const ownerIndex = await page.readOwnerColumnIndex();
    // Шаг 1: собственный профиль техника A.
    await page.checkText(
      page.getOwnerCompany(data.ownProfileName, ownerIndex),
      formatExactText(data.ownCompany),
      data.expected.ownOwner,
    );
    // Шаг 2: профиль, расшаренный техником B.
    await page.checkText(
      page.getOwnerCompany(data.sharedProfileName, ownerIndex),
      formatExactText(data.sharedCompany),
      data.expected.sharedOwner,
    );
    await page.checkText(
      page.getUsesLeft(data.sharedProfileName, ownerIndex),
      formatExactText(data.usesLeft),
      expectedResult,
    );
  }
}
