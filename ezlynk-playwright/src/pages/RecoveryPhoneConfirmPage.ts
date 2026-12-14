import { expect, test, type Locator, type Page } from '@playwright/test';
import { RECOVERY_PHONE_CONFIRM as data } from '../testdata/recoveryPhoneConfirm.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.js';
import { RecoveryPhoneCodePage } from './RecoveryPhoneCodePage.js';

type RecoveryPhoneConfirmFixtures = Parameters<
  Parameters<typeof import('../testdata/recoveryPhoneConfirmFixtures.js').test>[2]
>[0];

/** Наблюдаемое SMS на странице входящих: HTTP-статус страницы и 4-значный код из последнего SMS. */
type SmsCodeState = { inboxStatus: number; code: string };

/**
 * Оставляет в номере телефона только цифры (UI форматирует номер пробелами и дефисами).
 * @param phone Номер в любом формате.
 * @returns Цифры номера.
 */
function extractDigits(phone: string): string {
  return phone.replace(/\D/gu, '');
}

/**
 * Строит шаблон полного текста поля с номером телефона в любом форматировании (пробелы, дефисы, скобки).
 * @param phone Номер в любом формате.
 * @returns Шаблон: цифры номера по порядку, между ними — только нецифровые символы.
 */
export function buildPhonePattern(phone: string): RegExp {
  return new RegExp(`^\\D*${extractDigits(phone).split('').join('\\D*')}\\D*$`, 'u');
}

/**
 * Экран "Login Information" нового техника кейса AA-900075-001: мастер "Change Recovery Phone" →
 * "Verify Recovery Phone" с кодом из SMS. Preconditions (регистрация и подтверждение логина по IMAP,
 * "Access now" в TECHNICIAN, форма "Fill in to complete the registration") берутся из
 * CustomersEmptyListPage, локаторы "Login Information" и мастера — из RecoveryPhoneCodePage (AA-901020).
 */
export class RecoveryPhoneConfirmPage extends CustomersEmptyListPage {
  /** Экран "Login Information" и мастер recovery phone на той же странице браузера. */
  readonly loginInfo: RecoveryPhoneCodePage;

  /**
   * Связывает страницу кейса с браузером и адресом стенда.
   * @param page Страница теста.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(page: Page, baseUrl: string) {
    super(page, baseUrl);
    this.loginInfo = new RecoveryPhoneCodePage(page);
  }

  /**
   * Построитель адресов техника кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит ссылку "Add recovery phone" в поле "Recovery phone".
   * @returns Локатор ссылки.
   */
  get addRecoveryPhoneLink(): Locator {
    return this.loginInfo.addRecoveryPhoneLink.filter({ hasText: data.texts.addRecoveryPhone });
  }

  /**
   * Находит кнопку "Confirm" шага "Verify Recovery Phone".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.loginInfo.activeWizardStep
      .locator('app-button')
      .filter({ hasText: data.texts.confirm });
  }

  /**
   * Нажимает "Access now" в TECHNICIAN, если вход привёл на выбор портала, и дожидается портала техника.
   * Ссылка Customers у нового техника бывает скрытым дублем, поэтому ждём адрес портала.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      // На медленном стенде они появляются дольше настроенных 10 с.
      await test.step(`Дождаться выбора портала [путь=${data.routes.onboarding}]`, async () => {
        await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
      });
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника [путь=${data.routes.customers}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.customers), {
        timeout: data.pageLoadTimeoutMs,
        waitUntil: 'commit',
      });
    });
  }

  /**
   * Открывает "Login Information" из меню пользователя ("Login info") и дожидается строки "Recovery phone".
   * Без ожидания networkidle: у нового техника портал постоянно опрашивает стенд.
   */
  async openLoginInformation(): Promise<void> {
    const { loginInfo } = this;
    await test.step(`Дождаться загрузки портала [путь=${data.routes.customers}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await loginInfo.userMenuButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    await this.click(loginInfo.userMenuButton);
    await this.click(loginInfo.loginInfoMenuItem);
    await test.step(`Дождаться экрана Login Information [путь=${data.routes.loginInfo}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.loginInfo, {
        timeout: data.pageLoadTimeoutMs,
      });
      await loginInfo.recoveryPhoneValue.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Preconditions: подтверждённый техник кейса авторизован, открыт "Login Information", recovery phone не задан.
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.openLoginInformation();
    const phone = await this.loginInfo.readRecoveryPhoneNumber();
    if (phone !== null)
      throw new Error('Preconditions: у техника кейса уже задан "Recovery phone"');
  }

  /**
   * Шаг 2: вводит номер для приёма SMS в поле окна "Change Recovery Phone".
   * @param phone Номер для приёма SMS (по умолчанию SMS_PHONE_1 кейса AA-900075-001).
   */
  async fillRecoveryPhone(phone: string = data.smsPhone): Promise<void> {
    await this.fill(this.loginInfo.phoneInput, phone, { sensitive: true });
  }

  /**
   * Шаг 3: нажимает "Next", дожидается ответа на отправку кода и шага "Verify Recovery Phone".
   */
  async submitRecoveryPhone(): Promise<void> {
    const response = this.waitForResponse(this.page, (r) =>
      this.isRequest(r, data.verificationRequest),
    );
    await this.click(this.loginInfo.nextButton);
    const sent = await response;
    if (!sent.ok()) throw new Error(`Отправка кода: HTTP ${sent.status()}`);
    await this.waitFor(this.loginInfo.verificationCodeInput);
  }

  /**
   * Шаг 4 (чтение): открывает страницу входящих SMS номера в соседней вкладке и ждёт последнее SMS с 4-значным кодом.
   * @param smsInbox Страница входящих SMS: имя переменной окружения и адрес (по умолчанию SMS_INBOX_1).
   * @param smsInbox.name Имя переменной окружения страницы входящих.
   * @param smsInbox.url Адрес страницы входящих.
   * @returns HTTP-статус страницы входящих и код (пустая строка, если код не найден).
   */
  async readSmsCode(
    smsInbox: { name: string; url: string } = { name: 'SMS_INBOX_1', url: data.smsInboxUrl },
  ): Promise<SmsCodeState> {
    const inbox = await this.page.context().newPage();
    try {
      return await test.step(`Прочитать код из SMS [страница=${smsInbox.name}]`, async () => {
        const state: SmsCodeState = { inboxStatus: 0, code: '' };
        await expect
          .poll(
            async () => {
              const response = await inbox.goto(smsInbox.url, {
                timeout: data.pageLoadTimeoutMs,
                waitUntil: 'domcontentloaded',
              });
              state.inboxStatus = response?.status() ?? 0;
              // Страница закрыта (не 2xx) — ждать SMS на ней бессмысленно.
              if (!response?.ok()) return true;
              const match = data.smsCodePattern.exec(await inbox.locator('body').innerText());
              state.code = match?.[1] ?? match?.[2] ?? '';
              return state.code !== '';
            },
            { timeout: data.smsWaitMs, intervals: data.smsPollIntervalsMs },
          )
          .toBe(true);
        return state;
      });
    } finally {
      await inbox.close();
    }
  }

  /**
   * Шаг 4 (ввод): вводит код из SMS в поле "Enter verification code".
   * @param code 4-значный код из SMS.
   */
  async fillVerificationCode(code: string): Promise<void> {
    await this.fill(this.loginInfo.verificationCodeInput, code);
  }

  /**
   * Шаг 5: нажимает "Confirm" и дожидается закрытия окна.
   */
  async confirmRecoveryPhone(): Promise<void> {
    await this.click(this.confirmButton);
    await this.waitFor(this.loginInfo.activeWizardStep, 'detached');
  }

  /**
   * Cleanup: закрывает крестиком окно, оставшееся открытым после сбоя, и удаляет письма подтверждения.
   * Подтверждённый recovery phone по кейсу не удаляется.
   */
  async cleanUpCase(): Promise<void> {
    if (await this.loginInfo.activeWizardStep.isVisible())
      await this.click(this.loginInfo.closeButton);
    await this.cleanCase();
  }

  /**
   * Сценарий AA-900075-001: "Add recovery phone" → номер → "Next" → код из SMS → "Confirm",
   * номер отображается в поле "Recovery phone" вместо ссылки.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 5.1.
   */
  static async checkRecoveryPhoneConfirm({
    recoveryPhoneConfirmPage: page,
    expectedResult,
  }: RecoveryPhoneConfirmFixtures): Promise<void> {
    const { loginInfo } = page;
    // Шаг 1: "Add recovery phone" — ждём окно "Change Recovery Phone".
    await loginInfo.openChangeRecoveryPhone();
    // 1.1: окно "Change Recovery Phone" с полем номера и кнопкой "Next".
    await page.checkText(loginInfo.wizardTitle, data.texts.changeTitle, data.expected.changeModal);
    await page.checkVisibility(
      [loginInfo.phoneInput, loginInfo.nextButton],
      data.expected.changeModal,
    );
    // Шаг 2: номер SMS_PHONE_1.
    await page.fillRecoveryPhone();
    // Шаг 3: "Next".
    await page.submitRecoveryPhone();
    // 3.2: шаг "Verify Recovery Phone" с полем "Enter verification code" и кнопкой "Confirm".
    await page.checkText(loginInfo.wizardTitle, data.texts.verifyTitle, data.expected.verifyStep);
    await page.checkAttribute(
      loginInfo.verificationCodeInput,
      'placeholder',
      data.texts.codePlaceholder,
      {},
      data.expected.verifyStep,
    );
    await page.checkVisibility(
      [loginInfo.verificationCodeInput, page.confirmButton],
      data.expected.verifyStep,
    );
    // 3.1: на введённый номер пришло SMS с 4-значным кодом (страница входящих SMS_INBOX_1).
    const sms = await page.readSmsCode();
    await page.checkEqual(sms.inboxStatus, 200, data.expected.smsCode);
    await page.checkPattern(
      sms.code,
      new RegExp(`^\\d{${data.codeLength}}$`, 'u'),
      data.expected.smsCode,
    );
    // Шаг 4: код из последнего SMS в поле "Enter verification code".
    await page.fillVerificationCode(sms.code);
    // Шаг 5: "Confirm".
    await page.confirmRecoveryPhone();
    // 5.1: окно закрыто, вместо ссылки "Add recovery phone" отображается введённый номер.
    await page.checkElementCount(loginInfo.activeWizardStep, 0, data.expected.phoneShown);
    await page.checkElementCount(page.addRecoveryPhoneLink, 0, data.expected.phoneShown);
    await page.checkText(
      loginInfo.recoveryPhoneValue,
      buildPhonePattern(data.smsPhone),
      expectedResult,
    );
  }
}
