import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_ROW_MENU as data, type MenuRow } from '../testdata/configurationRowMenu.js';
import { ConfigurationRowContentPage } from './ConfigurationRowContentPage.js';

type ConfigurationRowMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRowMenuFixtures.js').test>[2]
>[0];

/**
 * Страница "Configurations" техника A (AA-900632-001): кнопка меню 3dot в строках custom- и
 * extended-конфигураций при наведении; Preconditions создают свою Custom ECM-конфигурацию, Cleanup удаляет её.
 */
export class ConfigurationRowMenuPage extends ConfigurationRowContentPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит в строке кнопку меню, показывающую иконку 3dot.
   * @param row Строка таблицы.
   * @returns Локатор кнопки меню с видимой иконкой 3dot.
   */
  findMenuButton(row: Locator): Locator {
    return row
      .locator(data.menuButtonSelector)
      .filter({ has: this.page.locator(`${data.menuIconSelector}:visible`) });
  }

  /**
   * Шаг 1 / 2: прокручивает список до строки и наводит на неё курсор.
   * @param menuRow Строка кейса.
   * @returns Локатор строки.
   */
  async hoverConfigurationRow(menuRow: MenuRow): Promise<Locator> {
    const row = await this.scrollToConfiguration(menuRow.name);
    await test.step(`Навести курсор на строку конфигурации [шаг=${menuRow.step}, тип=${menuRow.kind}, имя=${menuRow.name}]`, () =>
      this.hover(row.first()));
    return row.first();
  }

  /**
   * Сценарий AA-900632-001: при наведении на строки custom- (1.1) и extended-конфигурации (2.1) в строке
   * доступна кнопка с иконкой 3dot.
   * @param fixtures Стартовая страница "Configurations" техника A и текст пункта 2.1.
   */
  static async checkConfigurationRowMenu({
    configurationRowMenuPage: page,
    expectedResult,
  }: ConfigurationRowMenuFixtures): Promise<void> {
    const [custom, extended] = data.buildMenuRows(page.customConfigName);
    if (!custom || !extended) throw new Error('Не заданы строки конфигураций кейса');
    // Шаг 1: навести курсор на строку custom-конфигурации; 1.1.
    const customRow = await page.hoverConfigurationRow(custom);
    await page.checkVisibility(page.findMenuButton(customRow), data.buildMenuStep(custom));
    // Шаг 2: навести курсор на строку extended-конфигурации; 2.1.
    const extendedRow = await page.hoverConfigurationRow(extended);
    await page.checkVisibility(page.findMenuButton(extendedRow), expectedResult);
  }
}
