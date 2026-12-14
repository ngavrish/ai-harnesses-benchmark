import { test, type Locator, type Page, type Response } from '@playwright/test';
import { GUEST_RECOVERY_PHONE_VERIFY as data } from '../testdata/guestRecoveryPhoneVerify.js';
import { expect } from '../ui/failureEvidence.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type GuestRecoveryPhoneVerifyFixtures = Parameters<
  Parameters<typeof import('../testdata/guestRecoveryPhoneVerifyFixtures.js').test>[2]
>[0];

/**
 * Страница "Fill in to complete the registration" гостевого техника в кейсе AA-900075-002.
 * Preconditions (наследуются от GuestTechnicianRegistrationPage): логин прогона зарегистрирован и подтверждён
 * письмом по IMAP, "Access now" в TECHNICIAN, форма открыта; сценарий подтверждает "Recovery phone" кодом из SMS,
 * который читается со страницы SMS-ящика SMS_INBOX_2 во второй вкладке.
 */
export class GuestRecoveryPhoneVerifyPage extends GuestTechnicianRegistrationPage {
  /** Строки SMS-ящика с 4-значным кодом, которые были до нажатия "Verify recovery phone". */
  private smsBaseline = new Set<string>();
  private smsPage: Page | undefined;
  private smsProblem = '';
  verificationCode = '';

  /**
   * Находит видимую ссылку Customers портала техника: у нового техника в DOM есть скрытая копия ссылки.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Находит видимую ссылку "Verify recovery phone" регистрационной формы.
   * @returns Локатор ссылки.
   */
  get verifyRecoveryPhoneLink(): Locator {
    return this.registrationForm
      .locator('.verify-recovery-phone__button:visible')
      .filter({ hasText: data.texts.verifyLink });
  }

  /**
   * Находит активный шаг модального окна смены recovery phone.
   * @returns Локатор шага окна.
   */
  get activeModalStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага модального окна.
   * @returns Локатор заголовка.
   */
  get modalTitle(): Locator {
    return this.activeModalStep.locator('app-modal-title .title');
  }

  /**
   * Находит поле "Enter verification code" окна "Verify Recovery Phone".
   * @returns Локатор поля.
   */
  get verificationCodeInput(): Locator {
    return this.activeModalStep.locator('input[name="verificationCode"]');
  }

  /**
   * Находит кнопку "Confirm" окна "Verify Recovery Phone".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.activeModalStep.locator('app-button').filter({ hasText: data.texts.confirm });
  }

  /**
   * Preconditions: гостевой техник прогона на странице "Fill in to complete the registration",
   * поле "Recovery phone" доступно для редактирования.
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectCaseEmail();
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    // Первый вход нового техника перезагружает приложение через "/": ссылка появляется дольше обычного ожидания.
    await test.step(`Дождаться портала техника [ожидание_мс=${data.navigationTimeoutMs}]`, async () => {
      await this.customersLink.waitFor({ timeout: data.navigationTimeoutMs });
    });
    // Стенд не открывает форму сам: страница "Fill in to complete the registration" открывается по её адресу.
    await this.openRoute(data.routes.technicianCreate);
    await this.checkValue(this.emailInput, this.email);
    await this.checkEditable(this.recoveryPhoneInput);
  }

  /**
   * Берёт новый Email прогона и оставляет его авторизованным: регистрирует свободный адрес,
   * подтверждает его по письму "Confirm your EZ LYNK login" и входит.
   * @returns Email гостевого техника прогона.
   */
  override async selectCaseEmail(): Promise<string> {
    const email = data.buildEmail(test.info().repeatEachIndex + test.info().retry * 100);
    let code = await this.submitLogin(email);
    if (code === data.loginCodes.unknownEmail) {
      await this.registerEmail(email);
      code = await this.submitLogin(email);
    }
    if (code === data.loginCodes.unconfirmed) {
      await this.confirmEmail(email);
      code = await this.submitLogin(email);
    }
    await this.checkEqual(code, data.loginCodes.ok, 'Код входа подтверждённого логина прогона');
    const roles = await this.readAccountRoles();
    await this.checkEqual(
      roles.includes(data.roles.technician),
      false,
      'Наличие аккаунта техника у логина прогона',
    );
    return email;
  }

  /**
   * Шаг 1: вводит номер SMS_PHONE_2 в поле "Recovery phone".
   */
  async fillRecoveryPhone(): Promise<void> {
    await this.fill(this.recoveryPhoneInput, data.readEnv(data.env.phone), { sensitive: true });
  }

  /**
   * Шаг 2: нажимает "Verify recovery phone" и дожидается запроса отправки кода на номер.
   */
  async requestVerificationCode(): Promise<void> {
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.verificationRequest),
    );
    await this.click(this.verifyRecoveryPhoneLink);
    const result = await response;
    const body = (await result.text().catch(() => '')).replace(/\d{6,}/g, '<номер>').slice(0, 300);
    await this.checkEqual(
      result.ok(),
      true,
      `Успешность ${data.verificationRequest.method} ${data.verificationRequest.path} (HTTP ${result.status()}: ${body})`,
    );
  }

  /**
   * Открывает (или перезагружает) страницу SMS-ящика SMS_INBOX_2 во второй вкладке и читает строки с кодом.
   * Адрес ящика содержит номер телефона, поэтому в отчёт не пишется.
   * @returns Строки страницы с 4-значным кодом либо undefined, если страница недоступна.
   */
  async readSmsLines(): Promise<string[] | undefined> {
    return test.step(`Открыть страницу SMS-ящика [переменная=${data.env.inbox}]`, async () => {
      this.smsPage ??= await this.page.context().newPage();
      const response = await this.smsPage.goto(data.readEnv(data.env.inbox), {
        timeout: data.navigationTimeoutMs,
      });
      const status = response?.status() ?? 0;
      if (status >= 400 || status === 0) {
        this.smsProblem = `HTTP ${status}, заголовок "${await this.smsPage.title()}"`;
        return undefined;
      }
      const text = await this.smsPage.locator('body').innerText();
      return text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => data.sms.code.test(line));
    });
  }

  /**
   * Запоминает SMS, которые уже есть в ящике до запроса кода: код берётся только из нового SMS.
   * Недоступность ящика здесь не проверяется — её фиксирует пункт 2.2.
   */
  async readSmsBaseline(): Promise<void> {
    this.smsBaseline = new Set((await this.readSmsLines()) ?? []);
    if (this.smsProblem)
      test.info().annotations.push({ type: 'sms-inbox', description: this.smsProblem });
  }

  /**
   * Пункт 2.2: опрашивает SMS-ящик, пока не появится новое SMS с 4-значным кодом, и запоминает код.
   * @param expectedResult Текст ожидаемого результата для шага проверки.
   */
  async checkSmsCodeReceived(expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить SMS с кодом [ожидание_мс=${data.sms.waitMs}]`,
      async () => {
        await expect
          .poll(
            async () => {
              const lines = await this.readSmsLines();
              const fresh = (lines ?? []).find((line) => !this.smsBaseline.has(line));
              this.verificationCode = fresh?.match(data.sms.code)?.[1] ?? '';
              return this.verificationCode;
            },
            {
              message: `Новое SMS с 4-значным кодом на странице SMS_INBOX_2 (страница ящика: ${this.smsProblem || 'доступна'})`,
              timeout: data.sms.waitMs,
              intervals: [data.sms.pollIntervalMs],
            },
          )
          .toMatch(/^\d{4}$/);
      },
      expectedResult,
    );
  }

  /**
   * Шаги 3–4: вводит код из SMS в "Enter verification code" и нажимает "Confirm".
   */
  async confirmVerificationCode(): Promise<void> {
    await this.fill(this.verificationCodeInput, this.verificationCode, { sensitive: true });
    await this.click(this.confirmButton);
  }

  /**
   * Пункт 4.1: поле "Recovery phone" содержит введённый номер (сравниваются цифры: поле форматирует номер).
   * Номер не пишется в отчёт.
   * @param expectedResult Текст ожидаемого результата для шага проверки.
   */
  async checkRecoveryPhoneValue(expectedResult: string): Promise<void> {
    const expected = data.formatPhoneDigits(data.readEnv(data.env.phone));
    await this.verify(
      `Проверить номер в поле [поле=${data.fields.recoveryPhone}, ожидается=${data.env.phone}]`,
      async () => {
        const actual = data.formatPhoneDigits(await this.recoveryPhoneInput.inputValue());
        // Поле может показывать номер без кода страны (+1), поэтому совпадение — по окончанию номера.
        expect(
          actual.length >= 10 && expected.endsWith(actual),
          'Цифры поля "Recovery phone" совпадают с SMS_PHONE_2',
        ).toBe(true);
      },
      expectedResult,
    );
  }

  /** Cleanup: закрывает вкладку SMS-ящика и удаляет письма подтверждения; форма не отправляется. */
  override async cleanCase(): Promise<void> {
    await this.smsPage?.close();
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900075-002: "Verify recovery phone" открывает "Verify Recovery Phone", на номер приходит
   * SMS с 4-значным кодом; после "Confirm" поле "Recovery phone" содержит номер и не редактируется,
   * ссылка "Verify recovery phone" пропадает.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestRecoveryPhoneVerify({
    guestRecoveryPhoneVerifyPage: form,
    expectedResult,
  }: GuestRecoveryPhoneVerifyFixtures): Promise<void> {
    // Шаг 1: номер в поле "Recovery phone".
    await form.fillRecoveryPhone();
    await form.readSmsBaseline();
    // Шаг 2: "Verify recovery phone".
    await form.requestVerificationCode();
    await form.checkText(form.modalTitle, data.texts.modalTitle, data.expected.modalTitle);
    await form.checkAttribute(
      form.verificationCodeInput,
      'placeholder',
      data.texts.codePlaceholder,
      {},
      data.expected.modalCodeField,
    );
    await form.checkVisibility(form.confirmButton, data.expected.modalConfirm);
    await form.checkSmsCodeReceived(data.expected.smsCode);
    // Шаги 3–4: код из SMS и "Confirm".
    await form.confirmVerificationCode();
    await form.checkElementCount(form.activeModalStep, 0, data.expected.modalClosed);
    await form.checkRecoveryPhoneValue(data.expected.phoneValue);
    await form.checkEditable(form.recoveryPhoneInput, { not: true }, data.expected.phoneReadonly);
    await form.checkElementCount(form.verifyRecoveryPhoneLink, 0, expectedResult);
  }
}
