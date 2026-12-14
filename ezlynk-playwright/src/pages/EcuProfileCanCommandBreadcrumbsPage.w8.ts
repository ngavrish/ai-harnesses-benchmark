import type { Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_BREADCRUMBS as data } from '../testdata/ecuProfileCanCommandBreadcrumbs.w8.js';
import { EcuProfileCanBreadcrumbsPage } from './EcuProfileCanBreadcrumbsPage.w8.js';

type CanCommandBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandBreadcrumbsFixtures.w8.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Хлебные крошки страницы CAN-команды "AA-900398 cmd" публичной копии "AA-900398 CAN"
 * (AA-900398-001): подготовка копии с командой, переходы по крошкам и уборка.
 */
export class EcuProfileCanCommandBreadcrumbsPage extends EcuProfileCanBreadcrumbsPage {
  /**
   * Находит название последнего элемента хлебных крошек (текущая команда).
   * @returns Локатор последней крошки.
   */
  get commandLastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last .item-title');
  }

  /**
   * Находит название команды кейса в столбце "Command Name" таблицы CAN-команд.
   * @returns Локатор названия команды.
   */
  get caseCommandNameCell(): Locator {
    return this.getCommandRow(data.command.name).locator('.main-column .text-cell');
  }

  /**
   * Строит шаблон адреса вкладки или страницы копии кейса в корне Cal ID.
   * @param tab Окончание адреса: "info" или "can-commands".
   * @param commandPage Адрес страницы команды (с id команды после "can-commands").
   * @returns Регулярное выражение адреса.
   */
  buildProfilePattern(tab: 'info' | 'can-commands', commandPage = false): RegExp {
    const suffix = commandPage ? '/\\d+' : '';
    return new RegExp(`${this.buildProfileRoute(tab)}${suffix}(\\?.*)?$`);
  }

  /**
   * Открывает страницу команды кейса кликом по её названию в таблице CAN-команд.
   */
  async openCaseCommandPage(): Promise<void> {
    await this.click(this.caseCommandNameCell);
    await this.checkUrl(this.page, this.buildProfilePattern('can-commands', true));
    await this.checkText(this.commandLastCrumb, formatExactPattern(data.command.name));
  }

  /**
   * Открывает вкладку "CAN COMMANDS (1)" со страницы профиля и принимает "Disclaimer", если он появился.
   */
  async openCaseCanTab(): Promise<void> {
    await this.openCanCommandsTab();
    await this.checkUrl(this.page, this.buildProfilePattern('can-commands'));
    await this.checkText(this.activeProfileTab, data.canTabText);
  }

  /**
   * Выполняет Preconditions: вход, публичная копия "AA-900398 CAN" без CAN-команд, команда "AA-900398 cmd"
   * (Line 1: Arb id "7E0", byte 1 "01", интервал "None"), открыта страница команды.
   */
  async prepareCanCommandBreadcrumbsCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.crumbsProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'публикация';
    await this.publishCrumbsProfile();
    this.preparationStage = 'открытие вкладки CAN на PUBLIC';
    await this.openCrumbsCanTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    this.preparationStage = `создание команды ${data.command.name}`;
    await this.createCaseCommand(data.command);
    this.crumbsCommandCreated = true;
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'открытие страницы команды';
    await this.openCaseCommandPage();
  }

  /**
   * Cleanup: удаляет команду "AA-900398 cmd" на вкладке CAN-команд копии: 3dot → "Remove CAN command" → "Delete".
   */
  async removeCommandBreadcrumbsCommand(): Promise<void> {
    if (this.crumbsProfileId === undefined || !this.crumbsCommandCreated) return;
    await this.openCrumbsCanTab();
    const row = this.getCommandRow(data.command.name);
    await this.waitFor(row);
    await this.removeCommandRow(row);
    await this.waitFor(row, 'detached');
  }

  /**
   * Сценарий AA-900398-001: переходы по хлебным крошкам страницы CAN-команды публичного профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandPageBreadcrumbs({
    canCommandBreadcrumbsPage: page,
    expectedResult,
  }: CanCommandBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: ссылка "CAN commands" в хлебных крошках.
    await page.checkText(page.getCrumbsLink(4), formatExactPattern(data.canCommandsCrumb));
    await page.click(page.getCrumbsLink(4));

    // Проверка 1.1: вкладка "CAN COMMANDS (Y)" выбранного ECU-профиля.
    await page.checkUrl(
      page.page,
      page.buildProfilePattern('can-commands'),
      {},
      data.expected.canTab,
    );
    await page.checkText(page.activeProfileTab, data.canTabText, data.expected.canTab);
    await page.checkVisibility(page.caseCommandNameCell, data.expected.canTab);

    // Шаг 2: "AA-900398 cmd" в таблице.
    await page.openCaseCommandPage();

    // Проверка 2.1: крошки "Public ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900398 CAN > CAN commands > AA-900398 cmd".
    await page.checkCrumbItems(
      [
        data.publicRootCrumb,
        data.calId,
        data.profileName,
        data.canCommandsCrumb,
        data.command.name,
      ],
      data.expected.crumbs,
    );

    // Шаг 3: ссылка "AA-900398 CAN" в хлебных крошках.
    await page.click(page.getCrumbsLink(3));

    // Проверка 3.1: вкладка "INFO" страницы выбранного ECU-профиля.
    await page.checkUrl(page.page, page.buildProfilePattern('info'), {}, data.expected.infoTab);
    await page.checkText(page.activeProfileTab, data.infoTabText, data.expected.infoTab);

    // Шаг 4: вкладка "CAN COMMANDS (Y)".
    await page.openCaseCanTab();

    // Шаг 5: "AA-900398 cmd" в таблице.
    await page.openCaseCommandPage();

    // Шаг 6: ссылка "F_SUPERDUTY_1112_67LCA" в хлебных крошках.
    const folderLoaded = page.startStandResponseWait('GET', data.api.publicFolderList);
    await page.click(page.getCrumbsLink(2));
    await folderLoaded();

    // Проверка 6.1: корневая папка "F_SUPERDUTY_1112_67LCA" на вкладке "PUBLIC (N)".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicFolder}(\\?.*)?$`),
      {},
      data.expected.calIdRoot,
    );
    await page.checkCrumbItems([data.publicRootCrumb, data.calId], data.expected.calIdRoot);

    // Шаг 7: "AA-900398 CAN" в корневой папке Cal ID.
    const row = await page.findCrumbsProfileRow(data.profileName);
    await page.click(row.locator('.profile-name-link'));
    await page.checkUrl(page.page, page.buildProfilePattern('info'));

    // Шаг 8: вкладка "CAN COMMANDS (Y)".
    await page.openCaseCanTab();

    // Шаг 9: "AA-900398 cmd" в таблице.
    await page.openCaseCommandPage();

    // Шаг 10: ссылка "Public ECU Profiles" в хлебных крошках.
    await page.click(page.getCrumbsLink(1));

    // Проверка 10.1: вкладка "PUBLIC (N)" страницы раздела "ECU Profiles".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicList}(\\?.*)?$`),
      {},
      data.expected.publicTab,
    );
    await page.checkText(page.activeListTab, data.publicTabText, expectedResult);
  }
}
