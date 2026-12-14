import { ECU_PROFILE_CAN_COMMAND_DRAFT_BREADCRUMBS as data } from '../testdata/ecuProfileCanCommandDraftBreadcrumbs.w8.js';
import { EcuProfileCanCommandBreadcrumbsPage } from './EcuProfileCanCommandBreadcrumbsPage.w8.js';

type CanCommandDraftBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandDraftBreadcrumbsFixtures.w8.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение полного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatWholeText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Хлебные крошки страницы CAN-команды "AA-900398 cmd" draft-копии "AA-900398 CAN"
 * (AA-900398-002): подготовка draft-копии с командой и переходы по крошкам; уборка — из AA-900398-001.
 */
export class EcuProfileCanCommandDraftBreadcrumbsPage extends EcuProfileCanCommandBreadcrumbsPage {
  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900398 CAN" в корне Cal ID без CAN-команд, команда
   * "AA-900398 cmd" (Line 1: Arb id "7E0", byte 1 "01", интервал "None"), открыта страница команды.
   */
  async prepareCanCommandDraftBreadcrumbsCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.crumbsProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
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
   * Сценарий AA-900398-002: переходы по хлебным крошкам страницы CAN-команды draft-профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftCanCommandPageBreadcrumbs({
    canCommandDraftBreadcrumbsPage: page,
    expectedResult,
  }: CanCommandDraftBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: ссылка "CAN commands" в хлебных крошках.
    await page.checkText(page.getCrumbsLink(4), formatWholeText(data.canCommandsCrumb));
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

    // Проверка 2.1: крошки "Draft ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900398 CAN > CAN commands > AA-900398 cmd".
    await page.checkCrumbItems(
      [data.draftRootCrumb, data.calId, data.profileName, data.canCommandsCrumb, data.command.name],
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
    const folderLoaded = page.startStandResponseWait('GET', data.api.draftFolderList);
    await page.click(page.getCrumbsLink(2));
    await folderLoaded();

    // Проверка 6.1: корневая папка "F_SUPERDUTY_1112_67LCA" на вкладке "DRAFT (M)".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.draftFolder}(\\?.*)?$`),
      {},
      data.expected.calIdRoot,
    );
    await page.checkCrumbItems([data.draftRootCrumb, data.calId], data.expected.calIdRoot);

    // Шаг 7: "AA-900398 CAN" в корневой папке Cal ID.
    const row = await page.findCrumbsProfileRow(data.profileName);
    await page.click(row.locator('.profile-name-link'));
    await page.checkUrl(page.page, page.buildProfilePattern('info'));

    // Шаг 8: вкладка "CAN COMMANDS (Y)".
    await page.openCaseCanTab();

    // Шаг 9: "AA-900398 cmd" в таблице.
    await page.openCaseCommandPage();

    // Шаг 10: ссылка "Draft ECU Profiles" в хлебных крошках.
    await page.click(page.getCrumbsLink(1));

    // Проверка 10.1: вкладка "DRAFT (M)" страницы раздела "ECU Profiles".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.draftList}(\\?.*)?$`),
      {},
      data.expected.draftTab,
    );
    await page.checkText(page.activeListTab, data.draftTabText, expectedResult);
  }
}
