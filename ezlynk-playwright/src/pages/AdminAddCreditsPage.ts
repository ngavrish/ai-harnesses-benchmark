import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_ADD_CREDITS as data } from '../testdata/adminAddCredits.js';
import { AdminAddTokensPage } from './AdminAddTokensPage.js';
import { WebPageObject } from './WebPageObject.js';

type AdminAddCreditsFixtures = Parameters<
  Parameters<typeof import('../testdata/adminAddCreditsFixtures.js').test>[2]
>[0];

/** Устройство окна начисления ("ADD CREDITS" или "ADD TOKENS"), прочитанное со страницы. */
export type BalanceWindowView = {
  title: string;
  emailShown: boolean;
  pairs: string[];
  fieldPair: string;
  hint: string;
  buttons: string[];
};

/**
 * Раздел "Users Credit Balance" администратора AA (AA-901246-001): строка кастомера, кнопка "Add credits"
 * и окно "ADD CREDITS"; эталонное окно "ADD TOKENS" техника TECH_A открывается из глобального поиска.
 */
export class AdminAddCreditsPage extends WebPageObject {
  /** Вход и окно "ADD TOKENS" техника — переиспользуются из страницы кейса AA-901153-001. */
  readonly tokensPage: AdminAddTokensPage;

  /** Устройство эталонного окна "ADD TOKENS" техника TECH_A. */
  tokensWindow: BalanceWindowView | undefined;

  /** Email кастомера из его строки в "Users Credit Balance". */
  customerEmail = '';

  /** Исходный баланс кастомера ("Credits Left") до шага 1. */
  initialCredits = 0;

  /** Признак отправленного начисления: только тогда Cleanup возвращает баланс. */
  creditsSubmitted = false;

  /**
   * Связывает страницу администратора с браузерной страницей и Email техника для эталонного окна.
   * @param page Браузерная страница администратора.
   * @param technicianEmail Email техника, чьё окно "ADD TOKENS" служит эталоном.
   */
  constructor(
    readonly page: Page,
    technicianEmail: string,
  ) {
    super();
    this.tokensPage = new AdminAddTokensPage(page, technicianEmail);
  }

  /**
   * Находит поле "Search by name, email" раздела "Users Credit Balance".
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('app-table-filter-search').getByPlaceholder(data.texts.search);
  }

  /**
   * Находит строку кастомера кейса в таблице по точному имени.
   * @returns Локатор строки.
   */
  get customerRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page
        .locator('app-table-body-cell')
        .first()
        .filter({
          hasText: new RegExp(`^\\s*${data.customerName}\\s*$`),
        }),
    });
  }

  /**
   * Находит ячейку "Email" строки кастомера.
   * @returns Локатор ячейки.
   */
  get customerEmailCell(): Locator {
    return this.customerRow.locator('app-table-body-cell').nth(1);
  }

  /**
   * Находит ячейку "Credits Left" строки кастомера.
   * @returns Локатор ячейки.
   */
  get creditsLeftCell(): Locator {
    return this.customerRow.locator('app-table-body-cell').nth(2);
  }

  /**
   * Находит кнопку "Add credits" строки кастомера.
   * @returns Локатор кнопки.
   */
  get addCreditsButton(): Locator {
    return this.customerRow.locator('app-button').filter({ hasText: data.texts.addCredits });
  }

  /**
   * Находит окно "ADD CREDITS".
   * @returns Локатор окна.
   */
  get addCreditsModal(): Locator {
    return this.page.locator('app-add-credits-modal');
  }

  /**
   * Находит поле "Credits to add" окна "ADD CREDITS".
   * @returns Локатор поля.
   */
  get creditsToAddInput(): Locator {
    return this.addCreditsModal.locator('input[name="creditsToAdd"]');
  }

  /**
   * Находит кнопку окна начисления по тексту в нижней панели окна.
   * @param modal Окно начисления.
   * @param name Текст кнопки.
   * @returns Локатор кнопки.
   */
  findFooterButton(modal: Locator, name: string): Locator {
    return modal.locator('app-modal-footer app-button').filter({ hasText: name });
  }

  /**
   * Дожидается окна начисления: поле ввода и целое число в "Current balance".
   * @param modal Окно начисления.
   */
  async waitForBalanceWindow(modal: Locator): Promise<void> {
    await this.waitFor(modal.locator('app-pair input'));
    await this.checkText(
      this.tokensPage.findPairValue(modal, data.texts.currentBalance),
      /^\s*-?\d+\s*$/,
    );
  }

  /**
   * Читает устройство окна начисления: заголовок, Email в карточке, названия строк балансов,
   * строку с полем ввода, подсказку поля и кнопки.
   * @param modal Окно начисления.
   * @param email Email, который должен быть в карточке окна.
   * @returns Устройство окна.
   */
  async readBalanceWindow(modal: Locator, email: string): Promise<BalanceWindowView> {
    return test.step(`Прочитать окно начисления [локатор=${modal}]`, async () => {
      /**
       * Обрезает пробелы по краям каждого текста.
       * @param texts Тексты элементов.
       * @returns Тексты без пробелов по краям.
       */
      const trim = (texts: string[]) => texts.map((text) => text.trim());
      return {
        title: (await modal.locator('app-modal-title .title').innerText()).trim(),
        emailShown: (await modal.locator('.panel-body-text-content').innerText()).trim() === email,
        pairs: trim(await modal.locator('app-pair-key').allInnerTexts()),
        fieldPair: (
          await modal
            .locator('app-pair')
            .filter({ has: this.page.locator('input') })
            .locator('app-pair-key')
            .innerText()
        ).trim(),
        hint: (await modal.locator('app-input-hint-container').innerText()).trim(),
        buttons: trim(await modal.locator('app-modal-footer app-button').allInnerTexts()),
      };
    });
  }

  /**
   * Переводит устройство окна "ADD TOKENS" в термины кредитов (tokens → credits) для сравнения структуры.
   * @param view Устройство окна "ADD TOKENS".
   * @returns То же устройство с заменой слова "tokens" на "credits".
   */
  convertTokensView(view: BalanceWindowView): BalanceWindowView {
    /**
     * Заменяет слово "tokens" на "credits" с сохранением регистра.
     * @param text Текст окна "ADD TOKENS".
     * @returns Текст в терминах кредитов.
     */
    const replaceTokens = (text: string) =>
      text
        .replace(/TOKENS/g, 'CREDITS')
        .replace(/Tokens/g, 'Credits')
        .replace(/tokens/g, 'credits');
    return {
      ...view,
      title: replaceTokens(view.title),
      pairs: view.pairs.map(replaceTokens),
      fieldPair: replaceTokens(view.fieldPair),
      hint: replaceTokens(view.hint),
    };
  }

  /**
   * Preconditions: вход администратором AA, эталонное окно "ADD TOKENS" техника TECH_A (закрывается
   * кнопкой "Cancel"), раздел "Users Credit Balance", поиск кастомера и исходное значение "Credits Left".
   */
  async prepareCreditsCase(): Promise<void> {
    await this.tokensPage.logIn();
    await this.tokensPage.openAddTokens();
    await this.waitForBalanceWindow(this.tokensPage.addTokensModal);
    this.tokensWindow = await this.readBalanceWindow(
      this.tokensPage.addTokensModal,
      this.tokensPage.technicianEmail,
    );
    await this.click(this.findFooterButton(this.tokensPage.addTokensModal, data.texts.cancel));
    await this.waitFor(this.tokensPage.addTokensModal, 'detached');
    await this.openUsersCreditBalance();
    await this.findCustomer();
    this.customerEmail = (await this.customerEmailCell.innerText()).trim();
    this.initialCredits = await this.tokensPage.readBalance(this.creditsLeftCell);
    test.info().annotations.push({
      type: 'prep',
      description: `Исходный "Credits Left" кастомера "${data.customerName}": ${this.initialCredits}`,
    });
  }

  /**
   * Открывает стартовую страницу кейса — раздел "Users Credit Balance" (меню "Users Settings") — по его
   * адресу: в свёрнутом боковом меню пункт раздела скрыт.
   */
  async openUsersCreditBalance(): Promise<void> {
    const url = new URL(data.routes.usersCreditBalance, data.readEnv('WEB_BASE_URL')).toString();
    await test.step(`Открыть раздел "Users Credit Balance" [путь=${data.routes.usersCreditBalance}]`, async () => {
      await this.page.goto(url, { timeout: data.pageLoadTimeoutMs });
    });
    await this.waitFor(this.searchInput);
  }

  /** Вводит имя кастомера в "Search by name, email" и дожидается его строки с результатами поиска. */
  async findCustomer(): Promise<void> {
    const found = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'GET' &&
        data.api.findCustomers.test(new URL(response.url()).pathname),
    );
    await this.fill(this.searchInput, data.customerName);
    await this.checkEqual(
      (await found).ok(),
      true,
      `Успешность поиска кастомера [имя=${data.customerName}]`,
    );
    await this.checkElementCount(this.customerRow, 1);
  }

  /** Нажимает "Add credits" в строке кастомера и дожидается окна "ADD CREDITS". */
  async openAddCredits(): Promise<void> {
    await this.click(this.addCreditsButton);
    await this.waitForBalanceWindow(this.addCreditsModal);
  }

  /**
   * Вводит количество в "Credits to add", нажимает "Submit" и дожидается сохранения
   * PUT /api/admin/InAppPurchase/<id>/credits и закрытия окна.
   * @param credits Количество кредитов (отрицательное снимает кредиты).
   */
  async submitCredits(credits: number): Promise<void> {
    await this.fill(this.creditsToAddInput, String(credits));
    const saved = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'PUT' &&
        data.api.credits.test(new URL(response.url()).pathname),
    );
    await this.click(this.findFooterButton(this.addCreditsModal, data.texts.submit));
    await this.checkEqual((await saved).ok(), true, `Успешность PUT credits [кредиты=${credits}]`);
    await this.checkElementCount(this.addCreditsModal, 0);
  }

  /** Cleanup: возвращает исходный баланс кастомера значением -10 ("Add credits" → -10 → "Submit"). */
  async cleanCreditsCase(): Promise<void> {
    if (!this.creditsSubmitted) return;
    if (await this.addCreditsModal.isVisible()) {
      await this.click(this.findFooterButton(this.addCreditsModal, data.texts.cancel));
      await this.waitFor(this.addCreditsModal, 'detached');
    }
    await this.openUsersCreditBalance();
    await this.findCustomer();
    await this.openAddCredits();
    await this.submitCredits(data.credits.revert);
    await this.checkText(this.creditsLeftCell, String(this.initialCredits));
  }

  /**
   * Сценарий AA-901246-001: "Add credits" открывает окно "ADD CREDITS", устроенное как "ADD TOKENS"
   * техника (1.1); после ввода 10 и "Submit" "Credits Left" кастомера = исходный баланс + 10 (3.1).
   * @param fixtures Подготовленная строка кастомера и текст ожидаемого результата.
   */
  static async checkCreditsWindowAndBalance({
    adminAddCreditsPage: admin,
    expectedResult,
  }: AdminAddCreditsFixtures): Promise<void> {
    // Шаг 1: в строке кастомера нажать "Add credits".
    await admin.openAddCredits();
    const creditsWindow = await admin.readBalanceWindow(admin.addCreditsModal, admin.customerEmail);
    // 1.1: окно "ADD CREDITS" с Email кастомера, балансами, полем с подсказкой и кнопками.
    await admin.checkDeepEqual(
      creditsWindow,
      data.expectedView,
      '1.1 Окно "ADD CREDITS": Email кастомера, "Current balance", поле "Credits to add" с подсказкой ' +
        '"To remove credits, enter negative values", "Total balance", "Cancel" и "Submit"',
    );
    // 1.1: по структуре окно совпадает с окном "ADD TOKENS" техника (tokens → credits).
    await admin.checkDeepEqual(
      creditsWindow,
      admin.convertTokensView(admin.tokensWindow!),
      '1.1 Окно "ADD CREDITS" по структуре как окно "ADD TOKENS" техника',
    );
    // Шаги 2–3: ввести 10 в "Credits to add" и нажать "Submit".
    admin.creditsSubmitted = true;
    await admin.submitCredits(data.credits.add);
    // 3.1: "Credits Left" кастомера изменился на 10.
    await admin.checkText(
      admin.creditsLeftCell,
      String(admin.initialCredits + data.credits.add),
      expectedResult,
    );
  }
}
