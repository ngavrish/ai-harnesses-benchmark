import {
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import { CONFIRMED_EMAIL_TAKEN as data } from '../testdata/confirmedEmailTaken.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from '../testdata/registrationConfirmMail.js';
import { ConfirmedEmailTakenAccountPage } from './ConfirmedEmailTakenAccountPage.js';
import { RegistrationConfirmMailPage } from './RegistrationConfirmMailPage.js';

type ConfirmedEmailTakenFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmedEmailTakenFixtures.js').test>[2]
>[0];

/**
 * Страница "Create a login" кейса AA-900006-001: повторная регистрация с Email подтверждённого
 * пользователя, иконка (!) в поле "Email" и тултип "This email is already taken".
 */
export class ConfirmedEmailTakenPage extends RegistrationConfirmMailPage {
  /** Аккаунт Preconditions; через него Cleanup удаляет письма кейса из ящика. */
  account: ConfirmedEmailTakenAccountPage | undefined;

  /**
   * Связывает страницу с браузером и HTTP-контекстом API входа.
   * @param page Браузерная страница теста.
   * @param request HTTP-контекст Playwright (нужен и аккаунту в Preconditions).
   */
  constructor(
    page: Page,
    private readonly request: APIRequestContext,
  ) {
    super(page, request);
  }

  /**
   * Находит иконку (!) в поле "Email".
   * @returns Локатор изображения иконки ошибки.
   */
  get emailErrorIcon(): Locator {
    return this.getFieldError('email').errorIconImage;
  }

  /**
   * Находит тултип иконки (!) поля "Email".
   * @returns Локатор содержимого тултипа.
   */
  get emailErrorTooltip(): Locator {
    return this.getFieldError('email').errorTipContent;
  }

  /**
   * Preconditions: в отдельном браузерном контексте регистрирует и подтверждает Email прогона,
   * затем открывает страницу "Create a login" без авторизации в основном контексте.
   * @param browser Браузер теста.
   */
  async prepareConfirmedCase(browser: Browser): Promise<void> {
    const context = await browser.newContext();
    this.account = new ConfirmedEmailTakenAccountPage(await context.newPage(), this.request);
    try {
      this.caseEmail = await this.account.registerConfirmedAccount();
    } finally {
      await context.close();
    }
    await test.step(`Открыть страницу регистрации [адрес=${this.url}]`, async () => {
      await this.page.goto(this.url, { timeout: registration.pageTimeoutMs });
      await this.getField('email').waitFor({ timeout: registration.pageTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900006-001: регистрация с Email подтверждённого пользователя отклоняется,
   * в поле "Email" — иконка (!) с тултипом "This email is already taken".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmedEmailTaken({
    confirmedEmailTakenPage: signup,
    expectedResult,
  }: ConfirmedEmailTakenFixtures): Promise<void> {
    // Шаги 1–3: Email, Password, Confirm password.
    await signup.fill(signup.getField('email'), signup.email, { sensitive: true });
    await signup.fill(signup.getField('password'), registration.credentials.password, {
      sensitive: true,
    });
    await signup.fill(signup.getField('confirmPassword'), registration.credentials.password, {
      sensitive: true,
    });
    await signup.checkText(signup.pageHeader, registration.pageHeader, data.expected.form);
    await signup.checkVisibility(signup.registrationFields, data.expected.form);
    await signup.checkValue(signup.getField('email'), signup.email, data.expected.form);

    // Шаг 4: Proceed.
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(
      signup.getLegalModal(registration.termsTitle),
      data.expected.terms,
    );

    // Шаг 5: Accept в окне Terms of Use.
    await signup.submitLegalDocument();
    await signup.checkVisibility(
      signup.getLegalModal(registration.privacyTitle),
      data.expected.privacy,
    );

    // Шаг 6: Accept в окне Privacy Policy — стенд отклоняет занятый Email.
    const signUpResponse = signup.waitForResponse(signup.page, (response) =>
      response.url().includes(registration.api.signUp),
    );
    await signup.submitLegalDocument();
    await signUpResponse;
    await signup.checkVisibility(signup.emailErrorIcon, data.expected.icon);
    await signup.checkAttribute(
      signup.emailErrorIcon,
      'src',
      data.errorIconSource,
      {},
      data.expected.icon,
    );

    // Шаг 7: нажатие на иконку (!) в поле "Email".
    await signup.click(signup.emailErrorIcon);
    await signup.checkVisibility(signup.emailErrorTooltip, data.expected.tooltip);
    await signup.checkText(signup.emailErrorTooltip, data.tooltip, expectedResult);
  }
}
