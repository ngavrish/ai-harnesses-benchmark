import { test, type FrameLocator, type Locator } from '@playwright/test';
import { REFILL_CONFIRM_PAYMENT as data } from '../testdata/refillConfirmPayment.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type RefillConfirmPaymentFixtures = Parameters<
  Parameters<typeof import('../testdata/refillConfirmPaymentFixtures.js').test>[2]
>[0];

/**
 * Мастер "Refill balance" техника A: оплата токенов активной картой
 * ("2. SPECIFY PAYMENT INFO" → "3. CONFIRM PAYMENT" → "Confirm").
 */
export class RefillConfirmPaymentPage extends SupportedVehiclesPage {
  /** Баланс токенов в верхнем меню, записанный перед открытием "Refill balance". */
  balanceBefore?: number;

  /** Признак, что карту добавил этот прогон (Cleanup удаляет только её). */
  private cardAdded = false;

  /**
   * Находит количество токенов в верхнем меню.
   * @returns Локатор баланса компании.
   */
  get balanceButton(): Locator {
    return this.page.locator('[title^="Your company balance"]').first();
  }

  /**
   * Находит видимый шаг мастера "Refill balance".
   * @returns Локатор текущего шага мастера.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит все шаги мастера "Refill balance" (видимые и скрытые).
   * @returns Локатор шагов мастера.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит заголовок видимого шага мастера.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага мастера по названию.
   * @param name Название кнопки: "Next", "Confirm".
   * @returns Локатор кнопки.
   */
  findWizardButton(name: string): Locator {
    return this.wizardStep
      .locator('app-button')
      .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
  }

  /**
   * Находит уведомление о начале обработки платежа.
   * @returns Локатор заголовка уведомления.
   */
  get paymentNotification(): Locator {
    return this.page
      .locator('app-notification-container .notification__title')
      .filter({ hasText: new RegExp(`^\\s*${data.notification}\\s*$`) })
      .first();
  }

  /**
   * Находит значение "Active card" страницы "Billing info".
   * @returns Локатор блока карты.
   */
  get cardInfo(): Locator {
    return this.page.locator('app-container.billing-info-container .card-info');
  }

  /**
   * Находит окно "CONFIRMATION" с паролем.
   * @returns Локатор окна подтверждения паролем.
   */
  get passwordModal(): Locator {
    return this.page.locator('app-password-confirmation-modal app-modal-responsive');
  }

  /**
   * Вводит пароль {{TEST_PASSWORD}} в окне "CONFIRMATION" и нажимает "Confirm".
   */
  async confirmPassword(): Promise<void> {
    const password = this.passwordModal.locator('input[name="password"]');
    await this.waitFor(password);
    await this.fill(password, data.confirmationPassword, { sensitive: true });
    await this.click(this.passwordModal.locator('app-button').filter({ hasText: 'Confirm' }));
    await this.waitFor(password, 'detached');
  }

  /**
   * Открывает "Billing info" из меню пользователя и ждёт загрузки блока "Active card".
   */
  async openBillingInfo(): Promise<void> {
    await this.click(
      this.page.locator('.user-profile-menu app-user-profile-dropdown .profile-names'),
    );
    await this.click(
      this.page.locator('li.menu-list-item a').filter({ hasText: data.billingInfoItem }),
    );
    await test.step(`Дождаться страницы Billing info [путь=${data.routes.billingInfo}]`, async () => {
      await this.page.waitForURL(new RegExp(data.routes.billingInfo), {
        timeout: data.loginTimeoutMs,
      });
      await this.cardInfo
        .filter({ hasText: new RegExp(`${data.noCardText}|•`) })
        .waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Находит поле Stripe по имени среди фреймов окна "ADD NEW CARD".
   * @param modal Окно добавления карты.
   * @param name Имя поля: cardnumber, exp-date, cvc.
   * @returns Локатор поля во фрейме Stripe.
   */
  async findStripeInput(modal: Locator, name: string): Promise<Locator> {
    const frames = modal.locator('iframe[name^="__privateStripeFrame"]');
    await this.waitFor(frames.first());
    const count = await frames.count();
    for (let index = 0; index < count; index++) {
      const frame: FrameLocator = frames.nth(index).contentFrame();
      const input = frame.locator(`input[name="${name}"]`);
      if (await input.count()) return input;
    }
    throw new Error(`Поле Stripe ${name} не найдено`);
  }

  /**
   * Добавляет тестовую карту прогона: "Add new card" → пароль → данные карты → "Add".
   */
  async addCaseCard(): Promise<void> {
    await this.click(this.page.locator('.card-actions__link').filter({ hasText: 'Add new card' }));
    await this.confirmPassword();
    const modal = this.page.locator('app-add-new-payment-card-modal app-modal-responsive');
    const { card } = data;
    await this.fill(await this.findStripeInput(modal, 'cardnumber'), card.number, {
      sensitive: true,
    });
    await this.fill(await this.findStripeInput(modal, 'exp-date'), card.expiry, {
      sensitive: true,
    });
    await this.fill(await this.findStripeInput(modal, 'cvc'), card.cvc, { sensitive: true });
    await this.fill(modal.locator('input[name="holderName"]'), card.holderName);
    this.cardAdded = true;
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Add\s*$/ }));
    await test.step(`Дождаться добавления карты [ожидание_мс=${data.paymentTimeoutMs}]`, async () => {
      await modal.waitFor({ state: 'detached', timeout: data.paymentTimeoutMs });
      await this.cardInfo.filter({ hasText: '•' }).waitFor({ timeout: data.paymentTimeoutMs });
    });
  }

  /**
   * Читает количество токенов в верхнем меню.
   * @returns Баланс токенов.
   */
  async readBalance(): Promise<number> {
    await this.waitFor(this.balanceButton);
    return test.step(`Прочитать баланс [локатор=${this.balanceButton}]`, async () => {
      const text = (await this.balanceButton.innerText()).replace(/\D/g, '');
      if (!text) throw new Error('Баланс в верхнем меню не прочитан');
      return Number(text);
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, активная карта (своя добавляется, только если карты нет),
   * баланс до платежа записан, мастер открыт на "2. SPECIFY PAYMENT INFO" с 10 токенами.
   */
  async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openBillingInfo();
    // У техника A с активной подпиской карта уже есть и удалить её нельзя ("BANK CARD INFO REQUIRED").
    if ((await this.cardInfo.innerText()).trim() === data.noCardText) {
      await test.step(`Дождаться загрузки Stripe [объект=${'window.Stripe'}]`, async () => {
        await this.page.waitForFunction(() => 'Stripe' in window, undefined, {
          timeout: data.loginTimeoutMs,
        });
      });
      await this.addCaseCard();
    }
    this.balanceBefore = await this.readBalance();
    await this.click(this.balanceButton);
    await this.click(this.page.getByText(data.refillBalanceItem, { exact: true }));
    await this.confirmPassword();
    const tokensInput = this.wizardStep.locator('input[name="tokensToAdd"]');
    await this.waitFor(tokensInput);
    await this.fill(tokensInput, String(data.tokensToAdd));
    await this.click(this.findWizardButton('Next'));
    await this.waitFor(
      this.page.locator('app-modal-wizard-step.payment-info-step:not(.hidden-step)'),
    );
  }

  /**
   * Шаг 2: отмечает "I agree to the Terms and Conditions" (поведение стенда, решение заказчика 07.12)
   * и нажимает "Confirm"; ждёт создания платежа и обновления баланса после обработки.
   */
  async confirmPayment(): Promise<void> {
    const step = this.page.locator('app-modal-wizard-step.confirmation-step');
    const terms = step.locator('app-check-box label');
    await this.click(terms);
    await this.checkCheckbox(terms.locator('input[type="checkbox"]'));
    const paymentCreated = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.paymentIntent,
      { timeout: data.paymentTimeoutMs },
    );
    const balanceReloaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.balance,
      { timeout: data.paymentTimeoutMs },
    );
    await this.click(step.locator('app-button').filter({ hasText: /^\s*Confirm\s*$/ }));
    await test.step(`Дождаться обработки платежа [api=${data.api.paymentIntent}, баланс=${data.api.balance}]`, async () => {
      const response = await paymentCreated;
      if (!response.ok()) throw new Error(`Платёж не создан: ${response.status()}`);
      await balanceReloaded;
    });
  }

  /**
   * Cleanup: закрывает мастер "Refill balance", если он остался открытым после ошибки.
   */
  async closeWizard(): Promise<void> {
    if (!(await this.wizardStep.count())) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.wizardSteps.first(), 'detached');
  }

  /**
   * Cleanup: удаляет карту, добавленную этим прогоном ("Delete card" → пароль → "Delete").
   */
  async deleteCaseCard(): Promise<void> {
    if (!this.cardAdded) return;
    await this.openBillingInfo();
    if ((await this.cardInfo.innerText()).trim() === data.noCardText) return;
    await this.click(
      this.page.locator('app-container.billing-info-container app-context-menu .dropdown-icon'),
    );
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.deleteCardItem }),
    );
    await this.confirmPassword();
    const modal = this.page.locator('app-delete-modal app-modal-responsive');
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
    await this.waitFor(this.cardInfo.filter({ hasText: data.noCardText }));
    this.cardAdded = false;
  }

  /**
   * Сценарий AA-901031-001: "Next" → "3. CONFIRM PAYMENT", "Confirm" → окно закрыто,
   * уведомление об обработке, баланс увеличен на 10 токенов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPaymentConfirmed({
    refillConfirmPaymentPage: page,
    expectedResult,
  }: RefillConfirmPaymentFixtures): Promise<void> {
    if (page.balanceBefore === undefined) throw new Error('Баланс до платежа не записан');
    // Шаг 1: "Next" в окне "2. SPECIFY PAYMENT INFO".
    await page.click(page.findWizardButton('Next'));
    // 1.1: открыто окно "3. CONFIRM PAYMENT".
    await page.checkText(
      page.wizardTitle,
      data.titles.confirmPayment,
      data.expected.confirmPaymentOpened,
    );
    // Шаг 2: флажок "I agree to the Terms and Conditions" и "Confirm".
    await page.confirmPayment();
    // 2.1: окно мастера закрыто.
    await page.checkElementCount(page.wizardSteps, 0, data.expected.wizardClosed);
    // 2.2: уведомление "Your payment is being processed".
    await page.checkVisibility(page.paymentNotification, data.expected.notificationShown);
    // 2.3: баланс в верхнем меню = записанный баланс + 10.
    const expectedBalance = (page.balanceBefore + data.tokensToAdd).toLocaleString('en-US');
    await page.checkText(
      page.balanceButton,
      new RegExp(`^\\s*${expectedBalance}\\s*$`),
      expectedResult,
    );
  }
}
