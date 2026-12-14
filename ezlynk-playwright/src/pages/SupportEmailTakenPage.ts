import { test, type Locator, type Page } from '@playwright/test';
import { SUPPORT_EMAIL_TAKEN as data } from '../testdata/supportEmailTaken.js';
import { SignUpPage } from './SignUpPage.js';

type SupportEmailTakenFixtures = Parameters<
  Parameters<typeof import('../testdata/supportEmailTakenFixtures.js').test>[2]
>[0];

/**
 * Страница "Create a login" кейса AA-900006-003: регистрация с Email сотрудника поддержки стенда
 * отклоняется, в поле "Email" появляется иконка (!) с тултипом "This email is already taken".
 */
export class SupportEmailTakenPage extends SignUpPage {
  /**
   * Связывает страницу регистрации с браузером и адресом стенда из окружения.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page, data.credentials.baseUrl);
  }

  /**
   * Находит заголовок страницы "Create a login".
   * @returns Локатор заголовка публичной страницы.
   */
  get pageHeader(): Locator {
    return this.page.locator('.public-content__header-text');
  }

  /**
   * Находит полноэкранное модальное окно юридического документа с заданным заголовком.
   * @param title Заголовок документа.
   * @returns Локатор окна.
   */
  getLegalModal(title: string): Locator {
    return this.page
      .locator('app-modal-fullscreen .dialog-fullscreen')
      .filter({ has: this.page.locator('app-legal-document-title', { hasText: title }) });
  }

  /**
   * Открывает страницу "Create a login" и дожидается поля "Email".
   */
  async openSignUp(): Promise<void> {
    await test.step(`Открыть страницу регистрации [адрес=${this.url}]`, async () => {
      await this.page.goto(this.url, { timeout: data.pageTimeoutMs });
      await this.getField('email').waitFor({ timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Дожидается отрисовки юридического документа, прокручивает его до конца и нажимает "Accept".
   */
  async submitLegalDocument(): Promise<void> {
    await this.waitFor(this.renderedLegalDocumentFrame);
    await this.scrollToBottom(this.legalDocumentContent);
    await this.click(this.acceptButton);
  }

  /**
   * Читает код ошибки из тела ответа POST /api/account/signUp.
   * @param body Разобранное JSON-тело ответа.
   * @returns Значение поля error или undefined, если поля нет.
   */
  readErrorCode(body: unknown): unknown {
    return typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
  }

  /**
   * Сценарий AA-900006-003: регистрация с Email сотрудника поддержки проходит Terms of Use и
   * Privacy Policy, сервер отклоняет занятый Email, в поле "Email" появляется иконка (!),
   * по нажатию на неё — тултип "This email is already taken".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSupportEmailTaken({
    supportEmailTakenPage: signup,
    expectedResult,
  }: SupportEmailTakenFixtures): Promise<void> {
    const { email, password, confirmPassword } = data.credentials;
    const emailError = signup.getFieldError('email');

    // Шаг 1: Email.
    await signup.checkText(signup.pageHeader, data.pageHeader, data.expected.form);
    await signup.checkVisibility(signup.registrationFields, data.expected.form);
    await signup.fill(signup.getField('email'), email, { sensitive: true });
    // Значение сравнивается без вывода Email сотрудника поддержки в отчёт.
    await signup.checkEqual(
      (await signup.getInputValue(signup.getField('email'))) === email,
      true,
      'Поле "Email" содержит SUPPORT_EMAIL',
      data.expected.form,
    );

    // Шаг 2: Password — SUPPORT_PASSWORD; шаг 3: Confirm password — TEST_PASSWORD (как в кейсе).
    await signup.fill(signup.getField('password'), password, { sensitive: true });
    await signup.fill(signup.getField('confirmPassword'), confirmPassword, { sensitive: true });

    // Шаг 4: Proceed.
    await signup.click(signup.proceedButton);
    await signup.checkVisibility(signup.getLegalModal(data.termsTitle), data.expected.terms);

    // Шаг 5: Accept в окне Terms of Use.
    await signup.submitLegalDocument();
    await signup.checkVisibility(signup.getLegalModal(data.privacyTitle), data.expected.privacy);

    // Шаг 6: Accept в окне Privacy Policy — сервер отклоняет занятый Email.
    const signUpResponse = signup.waitForResponse(
      signup.page,
      (response) =>
        response.url().includes(data.api.signUp) && response.request().method() === 'POST',
    );
    await signup.submitLegalDocument();
    const response = await signUpResponse;
    await signup.checkEqual(
      response.status(),
      data.takenEmailStatus,
      'HTTP-статус ответа POST /api/account/signUp',
      data.expected.icon,
    );
    await signup.checkEqual(
      signup.readErrorCode(await response.json()),
      data.takenEmailError,
      'Код ошибки ответа POST /api/account/signUp',
      data.expected.icon,
    );
    await signup.checkVisibility(emailError.errorIconImage, data.expected.icon);
    await signup.checkAttribute(
      emailError.errorIconImage,
      'src',
      data.errorIconSource,
      {},
      data.expected.icon,
    );

    // Шаг 7: нажатие на иконку (!) в поле "Email".
    await signup.click(emailError.errorIconImage);
    await signup.checkVisibility(emailError.errorTipContent, data.expected.tooltip);
    await signup.checkText(emailError.errorTipContent, data.tooltip, expectedResult);
  }
}
