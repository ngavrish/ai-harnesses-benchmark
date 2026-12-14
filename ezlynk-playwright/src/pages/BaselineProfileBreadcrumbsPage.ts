import type { Browser, Locator, Page } from '@playwright/test';
import { BASELINE_PROFILE_BREADCRUMBS as data } from '../testdata/baselineProfileBreadcrumbs.js';
import { BASELINE_PROFILE_CREATION as creation } from '../testdata/baselineProfileCreation.js';
import { BaselineProfileCreationPage } from './BaselineProfileCreationPage.js';

type BaselineProfileBreadcrumbsFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileBreadcrumbsFixtures.js').test>[2]
>[0];

/** Страница Baseline ECU-профиля администратора: хлебные крошки и возврат по ним. */
export class BaselineProfileBreadcrumbsPage extends BaselineProfileCreationPage {
  /**
   * Связывает страницу кейса с браузерной страницей администратора и именем профиля прогона.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного контекста техника A.
   * @param profileName Имя профиля кейса с меткой прогона.
   */
  constructor(page: Page, browser: Browser, profileName: string = data.profileName) {
    super(page, browser, profileName);
  }

  /**
   * Находит ссылку хлебных крошек по номеру.
   * @param position Номер ссылки крошек, начиная с 1.
   * @returns Локатор ссылки.
   */
  getCrumbLink(position: number): Locator {
    return this.page.locator(`app-breadcrumbs a[test-id="breadcrumb_item_${position}"]`);
  }

  /**
   * Находит последний (текущий) элемент хлебных крошек.
   * @returns Локатор названия последнего элемента.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит 3dot-меню страницы Baseline-профиля.
   * @returns Локатор меню профиля.
   */
  get profileMenu(): Locator {
    return this.page.locator('app-baseline-profile-context-menu');
  }

  /**
   * Находит активную вкладку раздела "Baselines & Configurations".
   * @returns Локатор активной вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит заголовок столбца "Cal ID" таблицы вкладки "BASELINES".
   * @returns Локатор заголовка столбца.
   */
  get calIdColumnHeader(): Locator {
    return this.page.locator('app-table-header-cell').filter({ hasText: data.calIdColumn });
  }

  /**
   * Находит строку Cal ID кейса в таблице вкладки "BASELINES".
   * @returns Локатор строки таблицы.
   */
  get caseCalIdRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('app-table-body-cell', {
        hasText: new RegExp(`^\\s*${data.calId}\\s*$`),
      }),
    });
  }

  /**
   * Создаёт профиль кейса мастером "Add Baseline profile" с ECM-файлом и открывает его страницу.
   */
  async createCaseProfile(): Promise<void> {
    await this.click(this.addBaselineButton);
    await this.checkText(this.wizardStepTitle, creation.stepTitles.name);
    await this.fill(this.nameInput, this.profileName);
    const nameValidated = this.waitForResponse(
      this.page,
      (response) => new URL(response.url()).pathname === creation.api.validateName && response.ok(),
    );
    await this.clickWizardButton('Next', creation.stepTitles.upload);
    await nameValidated;
    await this.selectBinary('ecm');
    await this.clickWizardButton('Next', creation.stepTitles.access);
    await this.clickWizardButton('Next', creation.stepTitles.description);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === creation.api.create &&
        response.ok(),
    );
    await this.click(this.getWizardButton('Submit'));
    await created;
    await this.checkElementCount(this.wizardStep, 0);
    await this.click(this.caseProfileTitle);
    await this.checkUrl(this.page, data.routes.profile);
    await this.waitFor(this.profileMenu);
  }

  /**
   * Выполняет Preconditions: вход администратором, файл техника A, новый профиль кейса открыт.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.createCaseProfile();
  }

  /**
   * Сценарий AA-901177-001: хлебные крошки страницы Baseline-профиля и переходы по ним.
   * @param fixtures Подготовленная страница профиля и текст ожидаемого результата.
   */
  static async checkBaselineProfileBreadcrumbs({
    baselineProfileBreadcrumbsPage: page,
    expectedResult,
  }: BaselineProfileBreadcrumbsFixtures): Promise<void> {
    // Шаг 1: крошки страницы профиля.
    await page.checkText(page.lastCrumb, page.profileName);
    await page.checkDeepEqual(
      (await page.breadcrumbs.allInnerTexts()).map((text) => text.trim()),
      [data.rootCrumb, data.calId, page.profileName],
      'Хлебные крошки страницы профиля',
      data.expected.chain,
    );
    // Шаг 2: крошка Cal ID.
    await page.click(page.getCrumbLink(2));
    await page.checkUrl(page.page, data.routes.calId);
    await page.checkVisibility(page.addBaselineButton, data.expected.calIdPage);
    // Шаг 3: крошка "Baselines".
    await page.click(page.getCrumbLink(1));
    await page.checkUrl(page.page, data.routes.baselines);
    await page.checkText(page.activeTab, data.baselinesTab);
    await page.checkVisibility(page.calIdColumnHeader);
    await page.checkVisibility(page.caseCalIdRow, expectedResult);
  }
}
