import { ECU_PROFILE_CAN_DRAFT_BREADCRUMBS as data } from '../testdata/ecuProfileCanDraftBreadcrumbs.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w8-1.js';
import { EcuProfileCanBreadcrumbsPage } from './EcuProfileCanBreadcrumbsPage.w8.js';

type CanDraftBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanDraftBreadcrumbsFixtures.w8.js').test>[2]
>[0];

/**
 * Хлебные крошки вкладки "CAN COMMANDS (1)" draft-копии "AA-900378 CAN" (AA-900378-002):
 * подготовка draft-копии с одной CAN-командой и переходы по крошкам; уборка — из AA-900378-001.
 * Только через UI: строка копии ищется прокруткой корня Cal ID, проверяются лишь ответы стенда
 * на запросы самого приложения; уборка удаляет только копию этого прогона по её id.
 */
export class EcuProfileCanDraftBreadcrumbsPage extends EcuProfileCanBreadcrumbsPage {
  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900378 CAN" в корне Cal ID с одной CAN-командой,
   * стартовая страница — её вкладка "CAN COMMANDS (1)".
   */
  async prepareCanDraftBreadcrumbsCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.crumbsProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openCrumbsCanTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    for (const command of data.commands) {
      this.preparationStage = `создание команды ${command.name}`;
      await this.createCaseCommand(command);
      this.crumbsCommandCreated = true;
    }
    this.preparationStage = 'стартовая вкладка CAN COMMANDS (1)';
    await this.checkText(this.activeProfileTab, data.caseCanTabText);
  }

  /**
   * Cleanup: удаляет CAN-команду "AA-900378 cmd" копии этого прогона. Под нагрузкой шлюз стенда
   * может вернуть ошибку на удаление: тогда вкладка открывается заново и по счётчику на ней видно,
   * осталась ли команда; удаление повторяется, пока команда есть и попытки не исчерпаны.
   */
  override async removeBreadcrumbsCaseCommand(): Promise<void> {
    if (this.crumbsProfileId === undefined || !this.crumbsCommandCreated) return;
    for (let attempt = 1; ; attempt += 1) {
      await this.openCrumbsCanTab();
      await this.checkText(this.activeProfileTab, data.anyCanTabText);
      const tabText = (await this.activeProfileTab.textContent()) ?? '';
      if (data.emptyCanTabText.test(tabText)) return;
      try {
        for (const command of data.commands) {
          const row = this.getCommandRow(command.name);
          await this.waitFor(row);
          await this.removeCommandRow(row);
          await this.waitFor(row, 'detached');
        }
        return;
      } catch (error) {
        if (attempt >= data.cleanupRemoveAttempts) throw error;
      }
    }
  }

  /**
   * Сценарий AA-900378-002: переходы по хлебным крошкам вкладки CAN-команд draft-профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftCanTabBreadcrumbs({
    canDraftBreadcrumbsPage: page,
    expectedResult,
  }: CanDraftBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: ссылка "F_SUPERDUTY_1112_67LCA" в хлебных крошках.
    const folderLoaded = page.startStandResponseWait('GET', data.api.draftFolderList);
    await page.click(page.getCrumbsLink(2));
    const folderResponse = await folderLoaded();
    await page.checkEqual(
      folderResponse.ok(),
      true,
      'список папки Cal ID на DRAFT получен приложением',
    );

    // Проверка 1.1: корневая папка Cal ID на вкладке "DRAFT (M)".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.draftFolder}(\\?.*)?$`),
      {},
      data.expected.calIdRoot,
    );
    await page.checkCrumbItems([data.draftRootCrumb, data.calId], data.expected.calIdRoot);

    // Шаг 2: "AA-900378 CAN" в корневой папке Cal ID.
    const row = await page.findCrumbsProfileRow(data.profileName);
    await page.click(row.locator('.profile-name-link'));
    await page.checkUrl(page.page, new RegExp(`${page.buildProfileRoute('info')}(\\?.*)?$`));
    await page.checkText(page.activeProfileTab, table.infoTabText);

    // Шаг 3: вкладка "CAN COMMANDS (1)".
    await page.openCanCommandsTab();
    await page.checkText(page.activeProfileTab, data.caseCanTabText);

    // Проверка 3.1: крошки "Draft ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900378 CAN".
    await page.checkCrumbItems(
      [data.draftRootCrumb, data.calId, data.profileName],
      data.expected.crumbs,
    );

    // Шаг 4: ссылка "Draft ECU Profiles" в хлебных крошках.
    await page.click(page.getCrumbsLink(1));

    // Проверка 4.1: вкладка "DRAFT (M)" страницы раздела "ECU Profiles".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.draftList}(\\?.*)?$`),
      {},
      data.expected.draftTab,
    );
    await page.checkText(page.activeListTab, data.draftTabText, expectedResult);
  }
}
