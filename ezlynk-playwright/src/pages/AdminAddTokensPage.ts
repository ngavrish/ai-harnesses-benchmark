import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_ADD_TOKENS as data } from '../testdata/adminAddTokens.js';
import { WebPageObject } from './WebPageObject.js';

type AdminAddTokensFixtures = Parameters<
  Parameters<typeof import('../testdata/adminAddTokensFixtures.js').test>[2]
>[0];

/** Сколько ждать кнопку "Add tokens" в раскрытом разделе "Technician". */
const ADD_TOKENS_WAIT_MS = 15000;
/** Сколько раз открывать результаты поиска, пока не появится кнопка "Add tokens". */
const SEARCH_OPEN_ATTEMPTS = 4;

/**
 * Окно "ADD TOKENS" администратора AA для техника кейса AA-901153-001.
 * Preconditions: вход администратором, глобальный поиск техника, "Add tokens" в разделе "Technician",
 * исходный баланс B из "Current balance"; Cleanup возвращает баланс значением -10.
 */
export class AdminAddTokensPage extends WebPageObject {
  /** Исходный баланс B техника из "Current balance". */
  initialBalance = 0;

  /** Признак успешно сохранённого начисления: только тогда Cleanup возвращает баланс. */
  tokensAdded = false;

  /**
   * Связывает страницу администратора с браузерной страницей и Email техника кейса.
   * @param page Браузерная страница администратора.
   * @param technicianEmail Email техника кейса.
   */
  constructor(
    readonly page: Page,
    readonly technicianEmail: string,
  ) {
    super();
  }

  /**
   * Находит поле глобального поиска "Search by name, email" в верхней панели.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('#searchFormInput');
  }

  /**
   * Находит значок поиска, раскрывающий свёрнутое поле поиска на узком экране.
   * @returns Локатор значка.
   */
  get searchIcon(): Locator {
    return this.page.getByRole('img', { name: 'Search icon' });
  }

  /**
   * Находит раздел "Technician" результатов глобального поиска.
   * @returns Локатор аккордеона раздела.
   */
  get technicianSection(): Locator {
    return this.page.locator('app-accordion.global-search-list__accordion').filter({
      has: this.page.locator('app-accordion-header h2', {
        hasText: new RegExp(`^\\s*${data.texts.technicianSection}\\s*$`),
      }),
    });
  }

  /**
   * Находит заголовок раздела "Technician", раскрывающий аккордеон.
   * @returns Локатор заголовка.
   */
  get technicianHeader(): Locator {
    return this.technicianSection.locator('app-accordion-header');
  }

  /**
   * Находит значение "Tokens left" техника в разделе "Technician".
   * @returns Локатор значения.
   */
  get tokensLeftValue(): Locator {
    return this.findPairValue(this.technicianSection, data.texts.tokensLeft);
  }

  /**
   * Находит кнопку "Add tokens" раздела "Technician".
   * @returns Локатор кнопки.
   */
  get addTokensButton(): Locator {
    return this.technicianSection.getByText(data.texts.addTokens, { exact: true });
  }

  /**
   * Находит окно "ADD TOKENS".
   * @returns Локатор окна.
   */
  get addTokensModal(): Locator {
    return this.page.locator('app-add-tokens-modal');
  }

  /**
   * Находит значение "Current balance" окна "ADD TOKENS".
   * @returns Локатор значения.
   */
  get currentBalanceValue(): Locator {
    return this.findPairValue(this.addTokensModal, data.texts.currentBalance);
  }

  /**
   * Находит поле "Tokens to add" окна "ADD TOKENS".
   * @returns Локатор поля.
   */
  get tokensToAddInput(): Locator {
    return this.addTokensModal.locator('input[name="tokensToAdd"]');
  }

  /**
   * Находит кнопку "Submit" окна "ADD TOKENS".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.addTokensModal.getByText(data.texts.submit, { exact: true });
  }

  /**
   * Находит значение пары "ключ — значение" (app-pair) по названию ключа.
   * @param scope Контейнер пары.
   * @param key Название ключа.
   * @returns Локатор значения пары.
   */
  findPairValue(scope: Locator, key: string): Locator {
    return scope
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: new RegExp(`^\\s*${key}\\s*$`) }),
      })
      .locator('app-pair-content');
  }

  /**
   * Preconditions: вход администратором AA, окно "ADD TOKENS" техника кейса и исходный баланс B.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAddTokens();
    this.initialBalance = await this.readBalance(this.currentBalanceValue);
    test.info().annotations.push({
      type: 'prep',
      description: `Исходный баланс B техника кейса: ${this.initialBalance}`,
    });
  }

  /** Выполняет вход администратором AA и дожидается верхней панели с поиском. */
  async logIn(): Promise<void> {
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(data.readEnv('WEB_BASE_URL'), { timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), data.readEnv('ADMIN_EMAIL'), {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), data.readEnv('ADMIN_PASSWORD'), {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться верхней панели администратора [локатор=${this.searchInput}]`, async () => {
      await this.searchInput
        .or(this.searchIcon)
        .first()
        .waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Ищет техника кейса глобальным поиском, раскрывает раздел "Technician" и открывает окно "ADD TOKENS".
   */
  async openAddTokens(): Promise<void> {
    if (!(await this.searchInput.isVisible())) await this.click(this.searchIcon);
    await this.fill(this.searchInput, this.technicianEmail, { sensitive: true });
    await this.press(this.searchInput, 'Enter');
    await test.step(`Дождаться результатов поиска [путь=${data.routes.search}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.search), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    // Кнопка "Add tokens" у только что созданного техника появляется в результатах поиска не сразу:
    // результаты открываются заново, пока кнопка не появится.
    for (let attempt = 1; ; attempt += 1) {
      await this.waitFor(this.technicianHeader);
      if (!(await this.addTokensButton.isVisible())) await this.click(this.technicianHeader);
      const shown = await this.addTokensButton
        .waitFor({ state: 'visible', timeout: ADD_TOKENS_WAIT_MS })
        .then(
          () => true,
          () => false,
        );
      if (shown || attempt >= SEARCH_OPEN_ATTEMPTS) break;
      await test.step(`Открыть результаты поиска заново [попытка=${attempt + 1}]`, () =>
        this.page.reload({ timeout: data.pageLoadTimeoutMs }));
    }
    await this.click(this.addTokensButton);
    await this.waitFor(this.tokensToAddInput);
  }

  /**
   * Дожидается целого числа в значении и читает его.
   * @param locator Локатор значения баланса.
   * @returns Число токенов.
   */
  async readBalance(locator: Locator): Promise<number> {
    await this.checkText(locator, /^\s*-?\d+\s*$/);
    return test.step(`Прочитать баланс [локатор=${locator}]`, async () =>
      Number((await locator.innerText()).trim()));
  }

  /**
   * Вводит количество токенов в "Tokens to add", нажимает "Submit" и дожидается сохранения
   * POST /api/admin/Company/<id>/TokenBalance и закрытия окна.
   * @param tokens Количество токенов (отрицательное снимает токены).
   */
  async submitTokens(tokens: number): Promise<void> {
    await this.fill(this.tokensToAddInput, String(tokens));
    const saved = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'POST' &&
        data.api.tokenBalance.test(new URL(response.url()).pathname),
    );
    await this.click(this.submitButton);
    await this.checkEqual(
      (await saved).ok(),
      true,
      `Успешность POST TokenBalance [токены=${tokens}]`,
    );
    await this.checkElementCount(this.addTokensModal, 0);
  }

  /** Cleanup: возвращает исходный баланс B значением -10 через окно "ADD TOKENS" из глобального поиска. */
  async cleanCase(): Promise<void> {
    if (!this.tokensAdded) return;
    await this.openAddTokens();
    await this.checkText(this.currentBalanceValue, String(this.initialBalance + data.tokens.add));
    await this.submitTokens(data.tokens.revert);
    await this.checkText(this.tokensLeftValue, String(this.initialBalance));
  }

  /**
   * Сценарий AA-901153-001: после ввода 10 в "Tokens to add" и "Submit" значение "Tokens left"
   * техника в разделе "Technician" равно B + 10.
   * @param fixtures Подготовленное окно "ADD TOKENS" и текст ожидаемого результата.
   */
  static async checkTokensAdded({
    adminAddTokensPage: admin,
    expectedResult,
  }: AdminAddTokensFixtures): Promise<void> {
    // Шаги 1–2: ввести 10 в "Tokens to add" и нажать "Submit".
    admin.tokensAdded = true;
    await admin.submitTokens(data.tokens.add);
    // 2.1: "Tokens left" выбранного техника = B + 10.
    await admin.checkText(
      admin.tokensLeftValue,
      String(admin.initialBalance + data.tokens.add),
      expectedResult,
    );
  }
}
