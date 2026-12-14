import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w2.js';
import { REFILL_PAYMENT_MAILS as data } from '../testdata/refillPaymentMails.w5.js';
import { createRunEmail } from '../testdata/runData.w5.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.w5-1.js';

type RefillPaymentMailsFixtures = Parameters<
  Parameters<typeof import('../testdata/refillPaymentMailsFixtures.w5-1.js').test>[2]
>[0];

/**
 * Пополнение баланса техника прогона мастером "Refill balance" и письма об оплате (AA-901035-001).
 * Регистрация логина, подтверждение по письму, вход и аккаунт техника наследуются
 * от LoginBlockAccountPage; карта прогона добавляется и удаляется на странице "Billing Info".
 */
export class RefillPaymentMailsPage extends LoginBlockAccountPage {
  private caseEmail = '';
  private cardAdded = false;

  /**
   * Связывает объект страницы со страницей теста; данные кейса читаются только с экрана.
   * @param page Страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration" техника прогона.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Находит глобальный индикатор загрузки портала.
   * @returns Локатор видимого индикатора.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Находит кнопку меню пользователя в правом верхнем углу.
   * @returns Локатор кнопки.
   */
  get userMenuButton(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Billing info" меню пользователя.
   * @returns Локатор пункта.
   */
  get billingInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: new RegExp(`^\\s*${data.billingInfoItem}\\s*$`) });
  }

  /**
   * Находит блок "Active card" страницы "Billing Info".
   * @returns Локатор блока.
   */
  get billingBlock(): Locator {
    return this.page.locator('app-container.billing-info-container');
  }

  /**
   * Находит надпись "None" блока "Active card".
   * @returns Локатор надписи.
   */
  get noCardMessage(): Locator {
    return this.billingBlock
      .locator('.card-info .card-info_message')
      .filter({ hasText: new RegExp(`^\\s*${data.noCardText}\\s*$`) });
  }

  /**
   * Находит метку привязанной карты блока "Active card".
   * @returns Локатор метки.
   */
  get activeCardName(): Locator {
    return this.billingBlock.locator('.card-info .card-name');
  }

  /**
   * Находит кнопку "Add new card".
   * @returns Локатор кнопки.
   */
  get addCardButton(): Locator {
    return this.billingBlock
      .locator('.card-actions__link')
      .filter({ hasText: new RegExp(`^\\s*${data.addCardButton}\\s*$`) });
  }

  /**
   * Находит окно "CONFIRMATION" с паролем.
   * @returns Локатор окна.
   */
  get confirmationModal(): Locator {
    return this.page.locator('app-password-confirmation-modal app-modal-responsive');
  }

  /**
   * Находит поле пароля окна "CONFIRMATION".
   * @returns Локатор поля.
   */
  get confirmationPasswordInput(): Locator {
    return this.confirmationModal.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Confirm" окна "CONFIRMATION".
   * @returns Локатор кнопки.
   */
  get confirmationButton(): Locator {
    return this.confirmationModal.locator('app-button').filter({ hasText: /^\s*Confirm\s*$/ });
  }

  /**
   * Находит окно "ADD NEW CARD".
   * @returns Локатор окна.
   */
  get addCardModal(): Locator {
    return this.page.locator('app-add-new-payment-card-modal app-modal-responsive');
  }

  /**
   * Находит поле "Cardholder's name" окна "ADD NEW CARD".
   * @returns Локатор поля.
   */
  get holderNameInput(): Locator {
    return this.addCardModal.locator('input[name="holderName"]');
  }

  /**
   * Находит кнопку "Add" окна "ADD NEW CARD".
   * @returns Локатор кнопки.
   */
  get addButton(): Locator {
    return this.addCardModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: /^\s*Add\s*$/ });
  }

  /**
   * Находит кнопку меню (три точки) привязанной карты.
   * @returns Локатор кнопки.
   */
  get cardMenuButton(): Locator {
    return this.billingBlock.locator(
      'app-user-billing-info-context-menu app-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит пункт "Delete card" меню карты.
   * @returns Локатор пункта.
   */
  get deleteCardMenuItem(): Locator {
    return this.billingBlock
      .locator('app-user-billing-info-context-menu app-context-menu-item .title')
      .filter({ hasText: new RegExp(`^\\s*${data.deleteCardItem}\\s*$`) });
  }

  /**
   * Находит кнопку "Delete" окна "DELETE THIS CARD?".
   * @returns Локатор кнопки.
   */
  get deleteCardButton(): Locator {
    return this.page
      .locator('app-delete-modal app-modal-responsive app-button')
      .filter({ hasText: /^\s*Delete\s*$/ });
  }

  /**
   * Находит баланс токенов в верхнем меню.
   * @returns Локатор баланса.
   */
  get balanceButton(): Locator {
    return this.page.locator(`[title^="${data.balanceTitle}"]`).first();
  }

  /**
   * Находит пункт "Refill balance" меню баланса.
   * @returns Локатор пункта.
   */
  get refillBalanceItem(): Locator {
    return this.page.getByText(data.refillBalanceItem, { exact: true });
  }

  /**
   * Находит все шаги мастера пополнения.
   * @returns Локатор шагов.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит видимый шаг мастера пополнения.
   * @returns Локатор шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит поле "Tokens to add" окна "1. ADD TOKENS".
   * @returns Локатор поля.
   */
  get tokensToAddInput(): Locator {
    return this.wizardStep.locator('input[name="tokensToAdd"]');
  }

  /**
   * Находит видимый шаг мастера по классу.
   * @param stepClass Класс шага: payment-info-step или confirmation-step.
   * @returns Локатор шага.
   */
  findWizardStep(stepClass: string): Locator {
    return this.page.locator(`app-modal-wizard-step.${stepClass}:not(.hidden-step)`);
  }

  /**
   * Находит кнопку подвала видимого шага мастера.
   * @param step Шаг мастера.
   * @param label Текст кнопки: Next или Confirm.
   * @returns Локатор кнопки.
   */
  findStepButton(step: Locator, label: string): Locator {
    return step.locator('app-button').filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) });
  }

  /**
   * Находит поле внутри фрейма платёжного модуля окна "ADD NEW CARD".
   * @param index Номер фрейма: 0 — номер карты, 1 — срок действия, 2 — код безопасности.
   * @param name Атрибут name поля внутри фрейма.
   * @returns Локатор поля.
   */
  findStripeInput(index: number, name: string): Locator {
    return this.addCardModal
      .frameLocator(`iframe[name^="__privateStripeFrame"] >> nth=${index}`)
      .locator(`input[name="${name}"]`);
  }

  /**
   * Preconditions: регистрирует и подтверждает логин прогона, создаёт аккаунт техника,
   * добавляет тестовую карту на "Billing Info" и открывает окно "1. ADD TOKENS".
   * @param attempt Номер попытки теста в воркере (repeat-each и retry): у каждой свой логин.
   */
  async prepareRefill(attempt: number): Promise<void> {
    this.caseEmail = createRunEmail(`${this.emailTag}-${attempt}`);
    const code = await this.readLoginErrorCode(this.caseEmail);
    if (code !== 'ok') await this.registerAndConfirm(this.caseEmail);
    await this.submitLogin(this.caseEmail);
    if (!(await this.readAccountRoles()).includes('technician')) {
      await this.openTechnicianPortal();
      await this.createTechnicianAccount(this.caseEmail);
    }
    await this.openPortal();
    await this.addCaseCard();
    await this.openAddTokens();
  }

  /**
   * Открывает портал техника полной загрузкой и ждёт платёжный модуль и список Customers.
   */
  async openPortal(): Promise<void> {
    const customers = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname === data.api.customerList,
      { timeout: data.pageTimeoutMs },
    );
    await this.openTechnicianPortal();
    await test.step(`Дождаться загрузки портала [api=${data.api.customerList}, объект=${'Stripe'}]`, async () => {
      await customers;
      await this.loadingSpinner.waitFor({ state: 'detached', timeout: data.pageTimeoutMs });
      await this.page.waitForFunction(() => 'Stripe' in window, undefined, {
        timeout: data.pageTimeoutMs,
      });
    });
  }

  /**
   * Открывает "Billing Info" через меню пользователя и ждёт блок "Active card".
   */
  async openBillingInfo(): Promise<void> {
    await this.click(this.userMenuButton);
    await this.click(this.billingInfoMenuItem);
    await test.step(`Дождаться страницы Billing Info [путь=${data.routes.billingInfo}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.billingInfo}$`), {
        timeout: data.pageTimeoutMs,
      });
      await this.noCardMessage.or(this.activeCardName).waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Вводит пароль кейса в окне "CONFIRMATION" и нажимает "Confirm".
   */
  async confirmPassword(): Promise<void> {
    await this.fill(this.confirmationPasswordInput, data.password, { sensitive: true });
    await this.click(this.confirmationButton);
  }

  /**
   * Preconditions: "Billing info" → "Add new card" → пароль → "Confirm" → данные тестовой карты → "Add".
   */
  async addCaseCard(): Promise<void> {
    await this.openBillingInfo();
    if (await this.activeCardName.isVisible()) {
      this.cardAdded = true;
      return;
    }
    await this.click(this.addCardButton);
    await this.confirmPassword();
    await this.fill(this.findStripeInput(0, 'cardnumber'), data.card.number);
    await this.fill(this.findStripeInput(1, 'exp-date'), data.card.expiry);
    await this.fill(this.findStripeInput(2, 'cvc'), data.card.cvc);
    await this.fill(this.holderNameInput, data.holderName);
    this.cardAdded = true;
    await this.click(this.addButton);
    await test.step(`Дождаться привязки карты [владелец=${data.holderName}]`, async () => {
      await this.addCardModal.waitFor({ state: 'detached', timeout: data.pageTimeoutMs });
      await this.activeCardName.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Preconditions: баланс в верхнем меню → "Refill balance" → пароль → "Confirm" → окно "1. ADD TOKENS".
   */
  async openAddTokens(): Promise<void> {
    await this.click(this.balanceButton);
    await this.click(this.refillBalanceItem);
    await this.confirmPassword();
    await test.step(`Дождаться окна пополнения [поле=${'tokensToAdd'}]`, async () => {
      await this.tokensToAddInput.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Шаг 1: 10 в "Tokens to add" → "Next" → "Next" → "I agree to the Terms and Conditions" → "Confirm"
   * и ожидание создания платежа и закрытия мастера.
   */
  async submitRefill(): Promise<void> {
    await this.fill(this.tokensToAddInput, String(data.tokensToAdd));
    await this.click(this.findStepButton(this.wizardStep, 'Next'));
    const paymentStep = this.findWizardStep('payment-info-step');
    await this.click(this.findStepButton(paymentStep, 'Next'));
    const confirmationStep = this.findWizardStep('confirmation-step');
    // Условия оплаты отмечаются перед "Confirm" (решение заказчика 07.12, поведение стенда).
    const terms = confirmationStep.locator('app-check-box label');
    await this.click(terms);
    await this.checkCheckbox(terms.locator('input[type="checkbox"]'));
    const payment = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.paymentIntent,
      { timeout: data.paymentTimeoutMs },
    );
    await this.click(this.findStepButton(confirmationStep, 'Confirm'));
    await test.step(`Дождаться обработки платежа [api=${data.api.paymentIntent}]`, async () => {
      const response = await payment;
      if (!response.ok()) throw new Error(`Платёж не создан: HTTP ${response.status()}`);
      await this.wizardSteps.first().waitFor({ state: 'detached', timeout: data.paymentTimeoutMs });
    });
  }

  /**
   * Шаг 2: ждёт в ящике письмо с темой на адрес техника прогона.
   * @param subject Точная тема письма.
   * @returns Найденные письма.
   */
  waitForPaymentMails(subject: string): Promise<MailMessage[]> {
    return this.waitForMails(this.getMailFilter(this.caseEmail, subject), 1);
  }

  /**
   * Cleanup: закрывает мастер пополнения, если он остался открытым после ошибки.
   */
  async closeWizard(): Promise<void> {
    if (!(await this.wizardStep.count())) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.wizardSteps.first().waitFor({ state: 'detached', timeout: data.pageTimeoutMs });
  }

  /**
   * Cleanup: удаляет письма об оплате, пришедшие на адрес техника прогона.
   */
  async deletePaymentMails(): Promise<void> {
    if (!this.caseEmail) return;
    for (const subject of Object.values(data.mail))
      await test.step(`Очистить ящик от писем об оплате [тема=${subject}]`, async () => {
        await expect(async () => {
          await this.inbox.deleteMails(
            await this.inbox.findMails(this.getMailFilter(this.caseEmail, subject)),
          );
        }).toPass({ timeout: data.cleanupTimeoutMs });
      });
  }

  /**
   * Cleanup: удаляет карту прогона ("Delete card" → пароль → "Confirm" → "Delete") и ждёт "None".
   */
  async deleteCaseCard(): Promise<void> {
    if (!this.cardAdded) return;
    await this.openBillingInfo();
    if (!(await this.activeCardName.isVisible())) return;
    await this.click(this.cardMenuButton);
    await this.click(this.deleteCardMenuItem);
    await this.confirmPassword();
    await this.click(this.deleteCardButton);
    await test.step(`Дождаться удаления карты [надпись=${data.noCardText}]`, async () => {
      await this.noCardMessage.waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Сценарий AA-901035-001: после пополнения на 10 токенов в ящик техника приходят письма
   * "Your payment is being processed" и "Your payment successfully completed".
   * @param fixtures Открытое окно "1. ADD TOKENS" и текст ожидаемого результата.
   */
  static async checkPaymentMails({
    refillPaymentMailsPage: page,
    expectedResult,
  }: RefillPaymentMailsFixtures): Promise<void> {
    // Шаг 1: 10 токенов → "Next" → "Next" → "Confirm".
    await page.submitRefill();
    // Шаг 2: проверить ящик техника.
    const processing = await page.waitForPaymentMails(data.mail.processing);
    const completed = await page.waitForPaymentMails(data.mail.completed);
    // 2.1: получены оба письма.
    await page.checkMinimum(
      processing.length,
      1,
      `Письма "${data.mail.processing}"`,
      data.expected.mails,
    );
    await page.checkMinimum(completed.length, 1, `Письма "${data.mail.completed}"`, expectedResult);
  }
}
