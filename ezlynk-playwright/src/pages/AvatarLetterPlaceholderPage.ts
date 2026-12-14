import { test, type Locator, type Response } from '@playwright/test';
import { AVATAR_LETTER_PLACEHOLDER as data } from '../testdata/avatarLetterPlaceholder.js';
import { LoginInfoEmailReadOnlyPage } from './LoginInfoEmailReadOnlyPage.js';

type AvatarLetterFixtures = Parameters<
  Parameters<typeof import('../testdata/avatarLetterPlaceholderFixtures.js').test>[2]
>[0];

/**
 * Проверяет, что ответ — сохранение данных пользователя (POST после галочки у "Name").
 * @param response — HTTP-ответ страницы.
 * @returns true для POST /api/web-application/user.
 */
function isSaveUserResponse(response: Response): boolean {
  return (
    response.request().method() === 'POST' && new URL(response.url()).pathname === data.api.saveUser
  );
}

/** Страница "Login Information": аватар меню пользователя, "Profile image" и "Name". */
export class AvatarLetterPlaceholderPage extends LoginInfoEmailReadOnlyPage {
  /** Исходное значение "Name" ('' — поле было пустым). */
  private originalName: string | undefined;

  /**
   * Находит плейсхолдер-букву аватара в правом верхнем углу.
   * @returns Локатор буквы.
   */
  get avatarLetter(): Locator {
    return this.userMenuToggle.locator('.placeholder .letter');
  }

  /**
   * Находит фото в аватаре правого верхнего угла (если оно загружено).
   * @returns Локатор изображения.
   */
  get avatarImage(): Locator {
    return this.userMenuToggle.locator('img');
  }

  /**
   * Находит пару блока Overview по названию строки.
   * @param key — Название строки.
   * @returns Локатор содержимого пары.
   */
  findPairContent(key: RegExp): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: key }) })
      .locator('app-pair-content');
  }

  /**
   * Находит кнопку "Upload image" строки "Profile image".
   * @returns Локатор кнопки.
   */
  get uploadImageButton(): Locator {
    return this.findPairContent(data.texts.profileImageKey)
      .locator('app-avatar-upload .upload')
      .filter({ hasText: data.texts.uploadImage });
  }

  /**
   * Находит поле "Name".
   * @returns Локатор компонента поля.
   */
  get nameField(): Locator {
    return this.findPairContent(data.texts.nameKey).locator('app-textarea');
  }

  /**
   * Находит отображаемое значение "Name" (вне режима правки).
   * @returns Локатор превью.
   */
  get namePreview(): Locator {
    return this.nameField.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит значок карандаша рядом с "Name".
   * @returns Локатор значка.
   */
  get namePencil(): Locator {
    return this.nameField.locator('.textarea__content__controls-img');
  }

  /**
   * Находит поле ввода "Name" в режиме правки.
   * @returns Локатор поля ввода.
   */
  get nameInput(): Locator {
    return this.nameField.locator('input');
  }

  /**
   * Находит галочку подтверждения "Name".
   * @returns Локатор галочки.
   */
  get nameConfirm(): Locator {
    return this.nameField.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Читает сохранённое значение "Name" из превью.
   * @returns Значение поля; '' если поле пустое (показана подсказка "Enter name").
   */
  async readNameValue(): Promise<string> {
    await this.waitFor(this.namePreview, 'attached');
    const classes = await this.getAttribute(this.namePreview, 'class', { required: true });
    if (classes.split(/\s+/).includes(data.emptyPreviewClass)) return '';
    return test.step(`Прочитать значение поля [поле=${'Name'}]`, async () =>
      ((await this.namePreview.textContent()) ?? '').trim());
  }

  /**
   * Вводит значение "Name": карандаш → ввод → галочка, и ждёт сохранения.
   * @param value — Новое значение ('' — очистить поле).
   */
  async setName(value: string): Promise<void> {
    await this.openNameEditor();
    await this.fill(this.nameInput, value);
    await this.confirmName();
  }

  /**
   * Нажимает значок карандаша рядом с "Name" и ждёт поле ввода.
   */
  async openNameEditor(): Promise<void> {
    await this.click(this.namePencil);
    await this.waitFor(this.nameInput);
  }

  /**
   * Очищает поле ввода "Name".
   */
  async clearName(): Promise<void> {
    await this.fill(this.nameInput, '');
  }

  /**
   * Подтверждает "Name" галочкой и ждёт успешного сохранения.
   */
  async confirmName(): Promise<void> {
    const saved = this.waitForResponse(this.page, isSaveUserResponse);
    await this.click(this.nameConfirm);
    const response = await saved;
    await this.checkEqual(response.status(), 200, 'Сохранение "Name" завершилось успешно');
    await this.waitFor(this.nameInput, 'hidden');
  }

  /**
   * Preconditions: вход техником A, "Login info", фото не загружено, запись исходного "Name",
   * ввод имени кейса с меткой прогона.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.click(this.userMenuToggle);
    await this.click(this.loginInfoItem);
    await this.checkUrl(this.page, data.routes.loginInfo);
    await this.waitFor(this.uploadImageButton);
    await this.checkElementCount(this.avatarImage, 0);
    this.originalName = await this.readNameValue();
    await this.setName(data.caseName);
    await this.checkText(this.namePreview, data.caseName);
  }

  /**
   * Cleanup: возвращает записанное исходное значение "Name" (пустое — оставляет поле пустым).
   */
  async restoreName(): Promise<void> {
    if (this.originalName === undefined) return;
    if ((await this.readNameValue()) === this.originalName) return;
    await this.setName(this.originalName);
  }

  /**
   * Сценарий AA-901013-001: буква аватара следует за "Name", затем за Email; есть "Upload image".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAvatarPlaceholder({
    avatarLetterPage: page,
    expectedResult,
  }: AvatarLetterFixtures): Promise<void> {
    // Шаг 1 → 1.1: плейсхолдер с первой буквой имени.
    await page.checkElementCount(page.avatarImage, 0);
    await page.checkText(page.avatarLetter, data.nameLetterPattern, data.expected.nameLetter);

    // Шаги 2–4: карандаш, очистка "Name", галочка.
    await page.openNameEditor();
    await page.clearName();
    await page.confirmName();

    // Шаг 5 → 5.1: плейсхолдер с первой буквой Email.
    await page.checkElementCount(page.avatarImage, 0);
    await page.checkText(page.avatarLetter, data.emailLetterPattern, data.expected.emailLetter);

    // Шаг 6 → 6.1: кнопка "Upload image" в строке "Profile image".
    await page.checkVisibility(page.uploadImageButton, data.expected.uploadButton);
    await page.checkText(page.uploadImageButton, data.texts.uploadImage, expectedResult);
  }
}
