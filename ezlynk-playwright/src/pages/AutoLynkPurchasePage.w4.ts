import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as data } from '../testdata/autoLynkPurchase.js';
import { AdminTokenBalancePage } from './AdminTokenBalancePage.js';
import { WebPageObject } from './WebPageObject.js';

type AutoLynkPurchaseFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkPurchaseFixtures.w4.js').test>[2]
>[0];

/** Вкладка "QUEUE" раздела "Auto Lynk" техника и визард покупки "Add lynk". */
export class AutoLynkPurchasePage extends WebPageObject {
  /** Число токенов, добавленных администратором в Preconditions (100 − B). */
  private addedTokens = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника и браузером для сессии администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста для отдельного контекста администратора.
   * @param vin Тестовый VIN кейса; по умолчанию VIN кейса AA-900910-001.
   */
  constructor(
    readonly page: Page,
    private readonly browser: Browser,
    protected readonly vin: string = data.vin,
  ) {
    super();
  }

  /**
   * Находит глобальный полноэкранный спиннер загрузки списка.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator(
      'body > div:not(.g-hidden) > .loading-spinner-container-new:not(.black)',
    );
  }

  /**
   * Находит загруженный баланс токенов в верхнем меню.
   * @returns Локатор баланса с числовым значением.
   */
  get loadedBalance(): Locator {
    return this.page
      .locator('[title^="Your company balance is"]:not([title^="Your company balance is null"])')
      .first();
  }

  /**
   * Находит строку тестового VIN в списке вкладки "QUEUE".
   * @returns Локатор строки списка.
   */
  get vinRow(): Locator {
    return this.page
      .locator('app-auto-lynk-queue app-table-body-row')
      .filter({ hasText: this.vin });
  }

  /**
   * Находит кнопку "Add lynk".
   * @returns Локатор кнопки открытия визарда.
   */
  get addLynkButton(): Locator {
    return this.page.locator('app-auto-lynk-container app-button-icon.add-lynk-button');
  }

  /**
   * Находит текущий видимый шаг визарда "Add lynk".
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-auto-lynk-add-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит видимый шаг визарда по его классу.
   * @param stepClass CSS-класс шага визарда.
   * @returns Локатор шага.
   */
  locateWizardStep(stepClass: string): Locator {
    return this.page.locator(
      `app-auto-lynk-add-modal app-modal-wizard-step.${stepClass}:not(.hidden-step)`,
    );
  }

  /**
   * Находит кнопку активного шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  locateWizardButton(text: string): Locator {
    return this.wizardStep.getByText(text, { exact: true });
  }

  /**
   * Находит строку итогов окна подтверждения с числовым значением.
   * @param title Название строки итогов.
   * @param value Ожидаемый вид значения строки.
   * @returns Локатор строки итогов.
   */
  locateSummaryRow(title: string, value: RegExp): Locator {
    return this.locateWizardStep('confirm-step')
      .locator('.summary-row')
      .filter({ has: this.page.locator('.summary-row__title', { hasText: title }) })
      .filter({ has: this.page.locator('.summary-row__value', { hasText: value }) });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Выполняет действие, загружающее список QUEUE, и дожидается ответа списка и скрытия спиннера.
   * @param action Действие, после которого страница запрашивает список.
   * @param search Ожидаемый поисковый запрос списка; без него подходит любой запрос списка.
   */
  async loadQueue(action: () => Promise<unknown>, search?: string): Promise<void> {
    // waitForRequest учитывает только запросы после подписки: поздний ответ прошлого обновления не подходит.
    const request = this.page.waitForRequest(
      (req) => {
        const url = new URL(req.url());
        return (
          req.method() === 'GET' &&
          url.pathname === data.api.queueList &&
          (search === undefined || url.searchParams.get('search') === search)
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    await action();
    await test.step(`Дождаться загрузки списка [api=${data.api.queueList}]`, async () => {
      await (await request).response();
    });
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Открывает вкладку "QUEUE" раздела "Auto Lynk" и дожидается загрузки списка и баланса.
   */
  async openQueue(): Promise<void> {
    await this.loadQueue(() =>
      test.step(`Открыть страницу стенда [путь=${data.routes.queue}]`, async () => {
        await this.page.goto(new URL(data.routes.queue, data.credentials.baseUrl).href, {
          timeout: data.loginTimeoutMs,
        });
      }),
    );
    await this.waitFor(this.loadedBalance);
  }

  /**
   * Расширяет период списка QUEUE: по умолчанию стенд показывает записи только за последние 7 дней,
   * а VIN кейсов куплены раньше. В календаре "Start" выбирается 1-е число месяца на
   * data.queuePeriodMonthsBack месяцев назад, в "End" — сегодняшний день, затем "Apply".
   * Период не сохраняется между загрузками страницы, поэтому вызывается после каждого openQueue.
   */
  async selectQueuePeriod(): Promise<void> {
    const picker = this.page.locator('app-auto-lynk-queue .range-dropdown-datepicker').first();
    const start = this.page.locator('.date-picker-holder.picker-left');
    const end = this.page.locator('.date-picker-holder:not(.picker-left)');
    await this.click(picker);
    for (let month = 0; month < data.queuePeriodMonthsBack; month += 1)
      await this.click(start.locator('.prev-month'));
    await this.click(start.locator('span.custom-day:not(.outside)', { hasText: /^\s*1\s*$/ }));
    await this.click(end.locator('span.custom-day:not(.outside):not(.disabled)').last());
    await this.loadQueue(() => this.click(this.page.getByText('Apply', { exact: true })));
  }

  /**
   * Читает количество токенов в верхнем меню.
   * @returns Баланс токенов техника.
   */
  async readBalance(): Promise<number> {
    const title = await this.getAttribute(this.loadedBalance, 'title', { required: true });
    const [, balance] = /(-?\d+)/.exec(title) ?? [];
    if (balance === undefined) throw new Error(`Баланс не найден в "${title}"`);
    return Number(balance);
  }

  /**
   * Удаляет тестовый VIN из QUEUE через 3dot → "Remove from the queue" → "Remove", если он в списке.
   */
  async removeQueuedVin(): Promise<void> {
    if ((await this.vinRow.count()) === 0) return;
    await this.click(this.vinRow.locator('app-context-menu'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.removeOption }),
    );
    const modal = this.page.locator('app-delete-modal app-modal-responsive');
    await this.checkText(modal.locator('app-modal-title .title'), data.removeModalTitle);
    const removed = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === `${data.api.purchase}/${this.vin}` &&
        response.ok(),
    );
    await this.click(modal.getByText('Remove', { exact: true }));
    await removed;
    await this.checkElementCount(this.vinRow, 0);
  }

  /**
   * Проходит визард "Add lynk" с планом "Receive Only" и тестовыми VIN до окна подтверждения.
   * @param vins VIN для покупки; по умолчанию — тестовый VIN кейса.
   */
  async openConfirmation(vins: readonly string[] = [this.vin]): Promise<void> {
    await this.click(this.addLynkButton);
    await this.waitFor(this.locateWizardStep('vehicle-type-step'));
    await this.click(this.locateWizardButton('Next'));
    const planColumn = this.locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: this.page.locator('.lynk-header__title', { hasText: data.plan }) });
    await this.click(planColumn.getByText('Select', { exact: true }));
    const itemStep = this.locateWizardStep('queue-item-step');
    const typeDropdown = itemStep.locator('app-dropdown.queue-item-step__dropdown');
    await this.click(typeDropdown);
    await this.click(
      typeDropdown.locator('app-dropdown-item').filter({ hasText: data.queueItemType }),
    );
    const vinInput = itemStep.locator('app-multiple-vin-inputs .tagify__input');
    for (const vin of vins) {
      await this.fill(vinInput, vin);
      await this.press(vinInput, 'Enter');
      await this.waitFor(itemStep.locator(`tag[value="${vin}"]`));
    }
    await this.click(this.locateWizardButton('Next'));
    await this.waitFor(this.locateWizardStep('notes-step'));
    await this.click(this.locateWizardButton('Next'));
    await this.waitFor(this.locateWizardStep('confirm-step'));
  }

  /**
   * Выполняет Preconditions: вход техником A, QUEUE без тестового VIN, баланс не меньше 100.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.removeQueuedVin();
    const balance = await this.readBalance();
    if (balance >= data.requiredBalance) return;
    this.addedTokens = data.requiredBalance - balance;
    await AdminTokenBalancePage.addTokens(this.browser, this.addedTokens);
    await this.openQueue();
  }

  /**
   * Выполняет Cleanup: удаляет тестовый VIN из QUEUE и списывает токены, добавленные в Preconditions.
   */
  async cleanUpCase(): Promise<void> {
    await this.openQueue();
    await this.removeQueuedVin();
    if (this.addedTokens === 0) return;
    await AdminTokenBalancePage.addTokens(this.browser, -this.addedTokens);
    this.addedTokens = 0;
  }

  /**
   * Сценарий AA-900910-001: окно "5. CONFIRMATION" показывает цену и количество, Submit выполняет покупку.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSubmitPurchase({
    autoLynkPurchasePage: page,
    expectedResult,
  }: AutoLynkPurchaseFixtures): Promise<void> {
    // Шаг 1: визард "Add lynk" до окна подтверждения.
    await page.openConfirmation();
    const confirmStep = page.locateWizardStep('confirm-step');
    await page.checkText(confirmStep.locator('app-modal-title .title'), data.confirmationTitle);
    await page.checkVisibility(
      [
        page.locateSummaryRow(data.summaryRows.tokensPerLynk, data.tokenAmount),
        page.locateSummaryRow(data.summaryRows.total, data.tokenAmount),
        page.locateSummaryRow(data.summaryRows.numberOfVins, data.numberOfVinsValue),
      ],
      data.expected.confirmationShown,
    );
    // Шаг 2: Submit.
    const purchased = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.purchase,
    );
    await page.click(page.locateWizardButton('Submit'));
    const response = await purchased;
    await page.checkEqual(response.ok(), true, `POST ${data.api.purchase} успешен`);
    await page.checkElementCount(page.wizardStep, 0);
    await page.checkVisibility(page.vinRow, expectedResult);
  }
}
