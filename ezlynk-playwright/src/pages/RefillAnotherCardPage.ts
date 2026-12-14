import { test, type FrameLocator, type Locator } from '@playwright/test';
import { REFILL_ANOTHER_CARD as data } from '../testdata/refillAnotherCard.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type RefillAnotherCardFixtures = Parameters<
  Parameters<typeof import('../testdata/refillAnotherCardFixtures.js').test>[2]
>[0];

type TestCard = typeof data.card;

/** Поля формы карты Stripe в порядке фреймов на странице. */
const STRIPE_FIELDS = ['cardnumber', 'exp-date', 'cvc'];

/**
 * Мастер "Refill balance" техника A: оплата токенов второй картой
 * ("2. SPECIFY PAYMENT INFO" → "Use another card" → "3. CONFIRM PAYMENT" → "Confirm").
 */
export class RefillAnotherCardPage extends SupportedVehiclesPage {
  /** Баланс токенов в верхнем меню, записанный перед открытием "Refill balance". */
  balanceBefore?: number;

  /** Активная карта техника A до кейса ("VISA •••• 4242"); Cleanup возвращает её. */
  private originalCardText?: string;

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
   * Находит шаг "2. SPECIFY PAYMENT INFO".
   * @returns Локатор шага с данными оплаты.
   */
  get paymentInfoStep(): Locator {
    return this.page.locator('app-modal-wizard-step.payment-info-step:not(.hidden-step)');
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
   * Читает текст "Active card" на странице "Billing info".
   * @returns Текст карты или "None".
   */
  async readCardInfo(): Promise<string> {
    return (await this.cardInfo.innerText()).trim();
  }

  /**
   * Находит поле Stripe по имени среди фреймов контейнера.
   * @param container Окно или шаг мастера с формой карты.
   * @param name Имя поля: cardnumber, exp-date, cvc.
   * @returns Локатор поля во фрейме Stripe.
   */
  async findStripeInput(container: Locator, name: string): Promise<Locator> {
    const frames = container.locator('iframe[name^="__privateStripeFrame"]');
    // Форма карты — три фрейма Stripe в порядке номер, срок, CVC; поля внутри загружаются позже фреймов.
    const index = STRIPE_FIELDS.indexOf(name);
    if (index < 0) throw new Error(`Поле Stripe ${name} не найдено`);
    const frame: FrameLocator = frames.nth(index).contentFrame();
    const input = frame.locator(`input[name="${name}"]`);
    await this.waitFor(input);
    return input;
  }

  /**
   * Заполняет форму карты: номер, срок, CVC (поля Stripe) и имя держателя.
   * @param container Окно или шаг мастера с формой карты.
   * @param card Данные тестовой карты.
   */
  async fillCardForm(container: Locator, card: TestCard): Promise<void> {
    await this.fill(await this.findStripeInput(container, 'cardnumber'), card.number, {
      sensitive: true,
    });
    await this.fill(await this.findStripeInput(container, 'exp-date'), card.expiry, {
      sensitive: true,
    });
    await this.fill(await this.findStripeInput(container, 'cvc'), card.cvc, { sensitive: true });
    await this.fill(container.locator('input[name="holderName"]'), card.holderName);
  }

  /**
   * Добавляет тестовую карту прогона: "Add new card" → пароль → данные карты → "Add".
   */
  async addCaseCard(): Promise<void> {
    await this.click(this.page.locator('.card-actions__link').filter({ hasText: 'Add new card' }));
    await this.confirmPassword();
    const modal = this.page.locator('app-add-new-payment-card-modal app-modal-responsive');
    await this.fillCardForm(modal, data.card);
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
    if ((await this.readCardInfo()) === data.noCardText) {
      await test.step(`Дождаться загрузки Stripe [объект=${'window.Stripe'}]`, async () => {
        await this.page.waitForFunction(() => 'Stripe' in window, undefined, {
          timeout: data.loginTimeoutMs,
        });
      });
      await this.addCaseCard();
    }
    this.originalCardText = await this.readCardInfo();
    this.balanceBefore = await this.readBalance();
    await this.click(this.balanceButton);
    await this.click(this.page.getByText(data.refillBalanceItem, { exact: true }));
    await this.confirmPassword();
    const tokensInput = this.wizardStep.locator('input[name="tokensToAdd"]');
    await this.waitFor(tokensInput);
    await this.fill(tokensInput, String(data.tokensToAdd));
    await this.click(this.findWizardButton('Next'));
    await this.waitFor(this.paymentInfoStep);
  }

  /**
   * Шаги 1–2: "Use another card" и данные второй тестовой карты.
   */
  async useAnotherCard(): Promise<void> {
    await this.click(
      this.paymentInfoStep.locator('a.use-another-card-link').filter({
        hasText: data.useAnotherCardLink,
      }),
    );
    await this.fillCardForm(this.paymentInfoStep, data.secondCard);
  }

  /**
   * Шаг 4: отмечает "I agree to the Terms and Conditions" (поведение стенда, решение заказчика 07.12)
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
   * Открывает пункт меню карты на странице "Billing info" и подтверждает паролем.
   * @param item Пункт меню: "Delete card", "Update card".
   */
  async openCardMenuItem(item: string): Promise<void> {
    await this.click(
      this.page.locator('app-container.billing-info-container app-context-menu .dropdown-icon'),
    );
    await this.click(this.page.locator('app-context-menu-item').filter({ hasText: item }));
    await this.confirmPassword();
  }

  /**
   * Удаляет активную карту ("Delete card" → пароль → "Delete").
   * @returns true, если карта удалена; false, если стенд не дал удалить ("BANK CARD INFO REQUIRED").
   */
  async deleteActiveCard(): Promise<boolean> {
    await this.openCardMenuItem(data.deleteCardItem);
    const modal = this.page.locator('app-delete-modal app-modal-responsive');
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
    const noCard = this.cardInfo.filter({ hasText: new RegExp(`^\\s*${data.noCardText}\\s*$`) });
    const infoOk = this.page.locator('app-info-modal app-button').filter({ hasText: /^\s*OK\s*$/ });
    await this.waitFor(noCard.or(infoOk));
    if (await noCard.count()) return true;
    await this.click(infoOk);
    await this.waitFor(infoOk, 'detached');
    return false;
  }

  /**
   * Заменяет активную карту: "Update card" → пароль → данные карты → "Save".
   * @param card Данные тестовой карты.
   */
  async updateActiveCard(card: TestCard): Promise<void> {
    await this.openCardMenuItem(data.updateCardItem);
    const modal = this.page.locator('app-update-payment-card-modal app-modal-responsive');
    await this.fillCardForm(modal, card);
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Save\s*$/ }));
    await test.step(`Дождаться замены карты [карта=${card.masked}]`, async () => {
      await modal.waitFor({ state: 'detached', timeout: data.paymentTimeoutMs });
      await this.cardInfo
        .filter({ hasText: new RegExp(`•\\s*${card.masked}`) })
        .waitFor({ timeout: data.paymentTimeoutMs });
    });
  }

  /**
   * Cleanup: удаляет вторую карту, если она сохранилась, и карту прогона; если стенд не даёт удалить
   * карту (активная подписка), возвращает исходную тестовую карту через "Update card".
   */
  async restoreActiveCard(): Promise<void> {
    if (this.originalCardText === undefined && !this.cardAdded) return;
    await this.openBillingInfo();
    const current = await this.readCardInfo();
    if (current === data.noCardText) return;
    if (current === this.originalCardText && !this.cardAdded) return;
    const deleted = await this.deleteActiveCard();
    if (deleted) {
      this.cardAdded = false;
      return;
    }
    if (current !== this.originalCardText) await this.updateActiveCard(data.card);
  }

  /**
   * Сценарий AA-901032-001: "Use another card" + вторая карта → "Next" → "3. CONFIRM PAYMENT",
   * "Confirm" → окно закрыто, уведомление об обработке, баланс увеличен на 10 токенов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAnotherCardPaymentConfirmed({
    refillAnotherCardPage: page,
    expectedResult,
  }: RefillAnotherCardFixtures): Promise<void> {
    if (page.balanceBefore === undefined) throw new Error('Баланс до платежа не записан');
    // Шаги 1–2: "Use another card", данные второй тестовой карты.
    await page.useAnotherCard();
    // Шаг 3: "Next".
    await page.click(page.findWizardButton('Next'));
    // 3.1: открыто окно "3. CONFIRM PAYMENT".
    await page.checkText(
      page.wizardTitle,
      data.titles.confirmPayment,
      data.expected.confirmPaymentOpened,
    );
    // Шаг 4: флажок "I agree to the Terms and Conditions" и "Confirm".
    await page.confirmPayment();
    // 4.1: окно мастера закрыто.
    await page.checkElementCount(page.wizardSteps, 0, data.expected.wizardClosed);
    // 4.2: уведомление "Your payment is being processed".
    await page.checkVisibility(page.paymentNotification, data.expected.notificationShown);
    // 4.3: баланс в верхнем меню = записанный баланс + 10.
    const expectedBalance = (page.balanceBefore + data.tokensToAdd).toLocaleString('en-US');
    await page.checkText(
      page.balanceButton,
      new RegExp(`^\\s*${expectedBalance}\\s*$`),
      expectedResult,
    );
  }
}
