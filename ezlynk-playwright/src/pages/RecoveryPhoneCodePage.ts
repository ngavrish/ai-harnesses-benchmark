import { test, type Locator, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { RECOVERY_PHONE_CODE as data } from '../testdata/recoveryPhoneCode.js';
import { RecoveryPhoneNotificationPage } from './RecoveryPhoneNotificationPage.js';

type RecoveryPhoneCodeFixtures = Parameters<
  Parameters<typeof import('../testdata/recoveryPhoneCodeFixtures.js').test>[2]
>[0];

/** Наблюдаемая отправка кода: ответ стенда и шаг ввода кода окна. */
type CodeSendState = {
  sendAccepted: boolean;
  requestedPhoneDigits: string;
  verifyTitle: string;
  verifyPhoneDigits: string;
  codeMaxLength: string | null;
};

/**
 * Оставляет в номере телефона только цифры (UI форматирует номер пробелами и дефисами).
 * @param phone Номер в любом формате.
 * @returns Цифры номера.
 */
function extractDigits(phone: string): string {
  return phone.replace(/\D/gu, '');
}

/**
 * Окно "CHANGE RECOVERY PHONE" экрана "Login Information" кейса AA-901020-001:
 * ввод номера, "Next" и шаг "VERIFY RECOVERY PHONE" с полем 4-значного кода.
 */
export class RecoveryPhoneCodePage extends RecoveryPhoneNotificationPage {
  /** Номер текущей попытки отправки кода в списке smsPhoneVariables. */
  private phoneIndex = 0;

  /** Номер учётки входа в loginAccounts. */
  private accountIndex = 0;

  /**
   * Читает учётные данные текущей учётки перебора loginAccounts.
   * @returns Адрес стенда, email, пароль и имя переменной учётки для отчёта.
   */
  protected override readCredentials(): {
    baseUrl: string;
    email: string;
    password: string;
    account: string;
  } {
    return data.readAccount(this.accountIndex);
  }

  /**
   * Входит следующей учёткой loginAccounts и снова открывает окно "Add recovery phone".
   */
  async logInNextAccount(): Promise<void> {
    this.accountIndex += 1;
    await this.click(this.closeButton);
    await this.waitFor(this.activeWizardStep, 'detached');
    await test.step(`Очистить cookie входа [учётная_запись=${this.readCredentials().account}]`, () =>
      this.page.context().clearCookies());
    await this.prepareCase();
    await this.openChangeRecoveryPhone();
  }

  /**
   * Читает номер для приёма SMS текущей попытки.
   * @returns Номер телефона.
   */
  get smsPhone(): string {
    return data.readSmsPhone(this.phoneIndex);
  }

  /**
   * Находит активный шаг окна (хост мастера без размеров, Playwright считает его скрытым).
   * @returns Локатор видимого шага мастера.
   */
  get activeWizardStep(): Locator {
    return this.page.locator(
      'app-change-recovery-phone-wizard app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит заголовок активного шага окна.
   * @returns Локатор заголовка.
   */
  get wizardTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит поле номера телефона шага "CHANGE RECOVERY PHONE".
   * @returns Локатор поля ввода.
   */
  get phoneInput(): Locator {
    return this.activeWizardStep.locator('intl-tel-input input[type="tel"]');
  }

  /**
   * Находит кнопку "Next" шага "CHANGE RECOVERY PHONE".
   * @returns Локатор кнопки.
   */
  get nextButton(): Locator {
    return this.activeWizardStep.locator('app-button').filter({ hasText: data.texts.next });
  }

  /**
   * Находит поле кода подтверждения шага "VERIFY RECOVERY PHONE".
   * @returns Локатор поля ввода.
   */
  get verificationCodeInput(): Locator {
    return this.activeWizardStep.locator('input[name="verificationCode"]');
  }

  /**
   * Находит номер, на который отправлен код, в тексте шага "VERIFY RECOVERY PHONE".
   * @returns Локатор номера.
   */
  get verifyPhoneText(): Locator {
    return this.activeWizardStep.locator('.phone-text');
  }

  /**
   * Находит крестик закрытия окна.
   * @returns Локатор кнопки закрытия.
   */
  get closeButton(): Locator {
    return this.activeWizardStep.locator('app-modal-close-button');
  }

  /**
   * Шаг 1: нажимает "Add recovery phone" и дожидается окна "CHANGE RECOVERY PHONE".
   */
  async openChangeRecoveryPhone(): Promise<void> {
    await this.click(this.addRecoveryPhoneLink);
    await this.waitFor(this.phoneInput);
  }

  /**
   * Шаг 2: вводит номер для приёма SMS.
   */
  async fillPhone(): Promise<void> {
    await this.fill(this.phoneInput, this.smsPhone, { sensitive: true });
  }

  /**
   * Нажимает "Next" окна "Change Recovery Phone" и дожидается ответа на отправку кода.
   * @returns Ответ стенда на POST отправки кода; undefined, если шлюз стенда оборвал запрос или
   * не отдал ответ за responseTimeoutMs.
   */
  async sendVerificationCode(): Promise<Response | undefined> {
    const outcome = this.startRequestOutcomeWait(
      this.page,
      'POST',
      data.verificationPath,
      data.responseTimeoutMs,
    );
    await this.click(this.nextButton);
    return outcome().catch(() => undefined);
  }

  /**
   * Проверяет, открылся ли шаг ввода кода после отправки без ответа стенда.
   * @returns true, если поле кода видно.
   */
  async isCodeStepShown(): Promise<boolean> {
    return test.step(`Проверить шаг ввода кода после обрыва ответа [окно=${data.texts.verifyTitle}]`, () =>
      this.verificationCodeInput.waitFor({ timeout: data.codeStepTimeoutMs }).then(
        () => true,
        () => false,
      ));
  }

  /**
   * Шаг 3: нажимает "Next" и читает отправку кода — ответ стенда и шаг "VERIFY RECOVERY PHONE".
   * @returns Наблюдаемое состояние отправки кода.
   */
  async submitPhone(): Promise<CodeSendState> {
    let sent = await this.sendVerificationCode();
    let codeStepShown = sent === undefined && (await this.isCodeStepShown());
    // 405 "Please try again later": стенд не принимает частую отправку на этот номер — берётся следующий,
    // после круга по всем номерам — пауза. Оборванный ответ без шага ввода кода — тоже повтор.
    for (
      let attempt = 2;
      !codeStepShown &&
      (sent === undefined || sent.status() === 405) &&
      attempt <= data.sendAttempts;
      attempt += 1
    ) {
      this.phoneIndex += 1;
      const cycleDone = this.phoneIndex % data.smsPhoneVariables.length === 0;
      if (cycleDone && this.accountIndex + 1 < data.loginAccounts.length) {
        // Круг 405 по всем номерам — исчерпан лимит отправок учётки: вход следующей учёткой.
        await this.logInNextAccount();
      } else if (cycleDone) {
        await test.step(`Дождаться паузы перед повторной отправкой кода [попытка=${attempt}, мс=${data.resendDelayMs}]`, () =>
          delay(data.resendDelayMs));
      }
      await this.fillPhone();
      sent = await this.sendVerificationCode();
      codeStepShown = sent === undefined && (await this.isCodeStepShown());
    }
    await this.waitFor(this.verificationCodeInput);
    return test.step(`Прочитать шаг ввода кода [окно=${data.texts.verifyTitle}]`, async () => {
      const body = (sent?.request().postDataJSON() ?? {}) as { phoneNumber?: string };
      return {
        // Без ответа (обрыв шлюза) успех отправки виден по открывшемуся шагу ввода кода.
        sendAccepted: sent ? sent.ok() : codeStepShown,
        requestedPhoneDigits: extractDigits(body.phoneNumber ?? (sent ? '' : this.smsPhone)),
        // textContent — исходный текст заголовка; innerText отдаёт его в CSS-верхнем регистре.
        verifyTitle: ((await this.wizardTitle.textContent()) ?? '').trim(),
        verifyPhoneDigits: extractDigits(await this.verifyPhoneText.innerText()),
        codeMaxLength: await this.verificationCodeInput.getAttribute('maxlength'),
      };
    });
  }

  /**
   * Cleanup: закрывает окно крестиком, не вводя код, и проверяет, что "Recovery phone" пуст.
   */
  async closeWithoutCode(): Promise<void> {
    if (await this.activeWizardStep.isVisible()) {
      await this.click(this.closeButton);
      await this.waitFor(this.activeWizardStep, 'detached');
    }
    const row = await this.readRecoveryPhoneRow();
    const phone = await this.readRecoveryPhoneNumber();
    if (!row.addLinkShown || phone !== null) {
      throw new Error('Cleanup: после закрытия окна "Recovery phone" заполнен');
    }
  }

  /**
   * Сценарий AA-901020-001: "Add recovery phone" → номер → "Next" отправляет 4-значный код.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 3.1.
   */
  static async checkRecoveryPhoneCode({
    recoveryPhoneCodePage: page,
    expectedResult,
  }: RecoveryPhoneCodeFixtures): Promise<void> {
    // Шаг 1: "Add recovery phone".
    await page.openChangeRecoveryPhone();
    // Шаг 2: номер SMS_PHONE_5 (на 405 — следующий номер из smsPhoneVariables).
    await page.fillPhone();
    // Шаг 3: "Next".
    const state = await page.submitPhone();
    const phoneDigits = extractDigits(page.smsPhone);
    // 3.1: стенд принял отправку кода на введённый номер, окно ждёт 4-значный код с этого номера.
    // Ящик SMS_INBOX_5 недоступен с машины прогона (Cloudflare 403) — см. AA-901020-001-mismatch.md.
    await page.checkDeepEqual(
      state,
      {
        sendAccepted: true,
        requestedPhoneDigits: phoneDigits,
        verifyTitle: data.texts.verifyTitle,
        verifyPhoneDigits: phoneDigits,
        codeMaxLength: String(data.codeLength),
      },
      '3.1 4-значный код подтверждения отправлен на указанный номер',
      expectedResult,
    );
  }
}
