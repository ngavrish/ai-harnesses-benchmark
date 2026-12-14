import { test, type Locator } from '@playwright/test';
import { CONFIGURATION_SECTIONS as data } from '../testdata/configurationSections.js';
import { ConfigurationBreadcrumbsPage } from './ConfigurationBreadcrumbsPage.js';

type ConfigurationSectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationSectionsFixtures.js').test>[2]
>[0];

/**
 * Страница конфигурации администратора: заголовок с именем и разделы страницы.
 * Preconditions (вход и открытие страницы из списка) наследуются от страницы крошек AA-901183-001.
 */
export class ConfigurationSectionsPage extends ConfigurationBreadcrumbsPage {
  /**
   * Находит заголовок верхней панели страницы конфигурации.
   * @returns Локатор заголовка с именем конфигурации.
   */
  get pageTitle(): Locator {
    return this.page.locator('app-panel-header.g-color-darkBlue .title');
  }

  /**
   * Находит заголовок раздела страницы конфигурации по названию.
   * @param name Название раздела, как его видит пользователь.
   * @returns Локатор заголовка раздела.
   */
  getSectionTitle(name: string): Locator {
    return this.page
      .locator('app-panel-header .title')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'i') });
  }

  /**
   * Проверяет, что раздел отображается с названием, которое видит пользователь.
   * @param name Ожидаемое название раздела.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkSectionTitle(name: string, expectedResult: string): Promise<void> {
    const title = this.getSectionTitle(name);
    await this.checkVisibility(title, expectedResult);
    const shown = await test.step(`Прочитать название раздела [раздел=${name}]`, async () =>
      (await title.innerText()).trim());
    await this.checkEqual(shown, name, `название раздела ${name}`, expectedResult);
  }

  /**
   * Сценарий AA-901184-001: имя конфигурации в заголовке и разделы страницы.
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата.
   */
  static async checkConfigurationSections({
    configurationSectionsPage: page,
    expectedResult,
  }: ConfigurationSectionsFixtures): Promise<void> {
    // Шаг 1: заголовок страницы.
    await page.checkText(page.pageTitle, data.configurationNamePattern, data.expected.name);
    // Шаг 1: разделы страницы.
    const [linkedCalIds, privateNotes, releaseNotes] = data.sections;
    await page.checkSectionTitle(linkedCalIds, expectedResult);
    await page.checkSectionTitle(privateNotes, expectedResult);
    await page.checkSectionTitle(releaseNotes, expectedResult);
  }
}
