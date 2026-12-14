import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_BREADCRUMBS as data } from '../testdata/ecuProfileCanBreadcrumbs.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.js';
import { EcuProfileCanTabCounterPage } from './EcuProfileCanTabCounterPage.js';

type CanBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanBreadcrumbsFixtures.js').test>[2]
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
 * Хлебные крошки вкладки "CAN COMMANDS (1)" публичной копии "AA-900378 CAN" (AA-900378-001):
 * подготовка копии с одной CAN-командой, переходы по крошкам и уборка.
 */
export class EcuProfileCanBreadcrumbsPage extends EcuProfileCanTabCounterPage {
  /** Id копии "AA-900378 CAN" этого прогона. */
  crumbsProfileId: number | undefined;

  /** Копия опубликована в корень Cal ID на PUBLIC. */
  private crumbsPublished = false;

  /** CAN-команда кейса создана. */
  protected crumbsCommandCreated = false;

  /**
   * Находит элементы хлебных крошек в порядке отображения.
   * @returns Локатор ссылок и последнего элемента крошек.
   */
  get crumbItems(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item');
  }

  /**
   * Находит ссылку хлебных крошек по номеру.
   * @param position Номер элемента крошек, начиная с 1.
   * @returns Локатор ссылки крошек.
   */
  getCrumbsLink(position: number): Locator {
    return this.page.locator(`app-breadcrumbs a[test-id="breadcrumb_item_${position}"]`);
  }

  /**
   * Находит активную вкладку раздела "ECU Profiles" (PUBLIC/DRAFT).
   * @returns Локатор активной вкладки списка.
   */
  get activeListTab(): Locator {
    return this.page.locator('a.tab.active[href^="/wp/ecuProfile/list/"]');
  }

  /**
   * Находит строки таблицы списка профилей.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Строит адрес страницы копии кейса в корне Cal ID.
   * @param tab Окончание адреса вкладки: "info" или "can-commands".
   * @returns Путь страницы профиля.
   */
  buildProfileRoute(tab: 'info' | 'can-commands'): string {
    const folder = this.crumbsPublished ? data.routes.publicFolder : data.routes.draftFolder;
    return `${folder}/profile/${this.crumbsProfileId}/${tab}`;
  }

  /**
   * Публикует draft-копию в корень Cal ID: 3dot → "Publish" → "Next" → "Publish".
   */
  async publishCrumbsProfile(): Promise<void> {
    await this.openDraftProfileInfo(this.crumbsProfileId ?? 0);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(table.publishOption));
    const stepTitle = this.publishStep.locator('app-modal-title .title');
    await this.checkText(stepTitle, table.publishStep1Title);
    await this.click(this.publishStep.locator('app-button').filter({ hasText: /^\s*Next\s*$/ }));
    await this.checkText(stepTitle, table.publishStep2Title);
    const publishPath = `/api/ECUProfile/${this.crumbsProfileId}/Publish`;
    const published = this.startStandResponseWait('POST', publishPath);
    await this.click(this.publishStep.locator('app-button').filter({ hasText: /^\s*Publish\s*$/ }));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    this.crumbsPublished = true;
    await this.waitFor(this.publishWizard, 'detached');
  }

  /**
   * Открывает вкладку CAN-команд копии кейса по её адресу и принимает "Disclaimer", если он появился.
   */
  async openCrumbsCanTab(): Promise<void> {
    await this.openRoute(this.buildProfileRoute('info'));
    await this.checkText(this.activeProfileTab, table.infoTabText);
    await this.openCanCommandsTab();
    await this.checkUrl(
      this.page,
      new RegExp(`${this.buildProfileRoute('can-commands')}(\\?.*)?$`),
    );
  }

  /**
   * Выполняет Preconditions: вход, публичная копия "AA-900378 CAN" с одной CAN-командой,
   * стартовая страница — её вкладка "CAN COMMANDS (1)".
   */
  async prepareCanBreadcrumbsCase(): Promise<void> {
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
    for (const command of data.commands) {
      this.preparationStage = `создание команды ${command.name}`;
      await this.createCaseCommand(command);
      this.crumbsCommandCreated = true;
    }
    this.preparationStage = 'стартовая вкладка CAN COMMANDS (1)';
    await this.checkText(this.activeProfileTab, data.caseCanTabText);
  }

  /**
   * Находит строку копии кейса в корне Cal ID, прокручивая порционно подгружаемый список.
   * @param name Точное имя профиля с меткой прогона.
   * @returns Локатор строки профиля.
   */
  async findCrumbsProfileRow(name: string = data.profileName): Promise<Locator> {
    const row = this.getProfileRow(name);
    await this.waitFor(this.listRows.first());
    const deadline = Date.now() + data.rowSearchTimeoutMs;
    while (!(await row.count())) {
      if (Date.now() > deadline) throw new Error(`Нет строки ${name} в корне Cal ID`);
      const loaded = await this.listRows.count();
      await test.step(`Прокрутить список к последней строке [строк=${loaded}]`, () =>
        this.listRows.last().scrollIntoViewIfNeeded());
      await this.waitFor(this.listRows.nth(loaded));
    }
    return row;
  }

  /**
   * Проверяет состав и порядок хлебных крошек.
   * @param expected Тексты элементов крошек в порядке отображения.
   * @param expectedResult Пункт Expected results, к которому относится проверка.
   */
  async checkCrumbItems(expected: string[], expectedResult: string): Promise<void> {
    await this.checkElementCount(this.crumbItems, expected.length, expectedResult);
    for (const [index, text] of expected.entries()) {
      await this.checkText(this.crumbItems.nth(index), formatExactText(text), expectedResult);
    }
  }

  /**
   * Cleanup: удаляет CAN-команду "AA-900378 cmd" на вкладке CAN-команд копии.
   */
  async removeBreadcrumbsCaseCommand(): Promise<void> {
    if (this.crumbsProfileId === undefined || !this.crumbsCommandCreated) return;
    await this.openCrumbsCanTab();
    for (const command of data.commands) {
      const row = this.getCommandRow(command.name);
      await this.waitFor(row);
      await this.removeCommandRow(row);
      await this.waitFor(row, 'detached');
    }
  }

  /**
   * Cleanup: удаляет копию кейса этого прогона с её вкладки INFO: 3dot → "Delete" → "Delete".
   */
  async deleteBreadcrumbsCaseProfile(): Promise<void> {
    if (this.crumbsProfileId === undefined) return;
    await this.openRoute(this.buildProfileRoute('info'));
    await this.checkText(this.activeProfileTab, table.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.deleteOption));
    const deleted = this.startStandResponseWait('DELETE', table.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление копии профиля принято стендом');
  }

  /**
   * Сценарий AA-900378-001: переходы по хлебным крошкам вкладки CAN-команд публичного профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanTabBreadcrumbs({
    canBreadcrumbsPage: page,
    expectedResult,
  }: CanBreadcrumbsFixtures): Promise<void> {
    const folderPattern = new RegExp(`${data.routes.publicFolder}(\\?.*)?$`);

    // Шаг 1: ссылка "F_SUPERDUTY_1112_67LCA" в хлебных крошках.
    const folderLoaded = page.startStandResponseWait('GET', table.api.publicList);
    await page.click(page.getCrumbsLink(2));
    await folderLoaded();

    // Проверка 1.1: корневая папка Cal ID на вкладке "PUBLIC (N)".
    await page.checkUrl(page.page, folderPattern, {}, data.expected.calIdRoot);
    await page.checkCrumbItems([data.publicRootCrumb, data.calId], data.expected.calIdRoot);

    // Шаг 2: "AA-900378 CAN" в корневой папке Cal ID.
    const row = await page.findCrumbsProfileRow();
    await page.click(row.locator('.profile-name-link'));
    await page.checkUrl(page.page, new RegExp(`${page.buildProfileRoute('info')}(\\?.*)?$`));

    // Шаг 3: вкладка "CAN COMMANDS (1)".
    await page.openCanCommandsTab();
    await page.checkText(page.activeProfileTab, data.caseCanTabText);

    // Проверка 3.1: крошки "Public ECU Profiles > F_SUPERDUTY_1112_67LCA > AA-900378 CAN".
    await page.checkCrumbItems(
      [data.publicRootCrumb, data.calId, data.profileName],
      data.expected.crumbs,
    );

    // Шаг 4: ссылка "Public ECU Profiles" в хлебных крошках.
    await page.click(page.getCrumbsLink(1));

    // Проверка 4.1: вкладка "PUBLIC (N)" страницы раздела "ECU Profiles".
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicList}(\\?.*)?$`),
      {},
      data.expected.publicTab,
    );
    await page.checkText(page.activeListTab, data.publicTabText, expectedResult);
  }
}
