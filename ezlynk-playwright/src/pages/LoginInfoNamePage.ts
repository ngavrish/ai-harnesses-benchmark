import { test, type Locator } from '@playwright/test';
import { LOGIN_INFO_NAME as data } from '../testdata/loginInfoName.js';
import { ProfileAvatarUploadPage } from './ProfileAvatarUploadPage.js';

type LoginInfoNameFixtures = Parameters<
  Parameters<typeof import('../testdata/loginInfoNameFixtures.js').test>[2]
>[0];

/** Наблюдаемое состояние поля "Name": показанный текст и признак подсказки пустого поля. */
type NameState = { text: string; placeholderShown: boolean };

/** Экран "Login Information" техника: поле "Name" с карандашом и галочкой. */
export class LoginInfoNamePage extends ProfileAvatarUploadPage {
  /** Исходное имя до прогона; null — ещё не прочитано (Cleanup ничего не делает). */
  private originalName: string | null = null;

  /**
   * Находит поле "Name".
   * @returns Локатор поля.
   */
  get nameField(): Locator {
    return this.page.locator('app-textarea.name-field');
  }

  /**
   * Находит текст поля "Name" в режиме просмотра (имя или подсказка "Enter name").
   * @returns Локатор текста.
   */
  get namePreview(): Locator {
    return this.nameField.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит значок карандаша рядом с "Name".
   * @returns Локатор значка.
   */
  get namePencil(): Locator {
    return this.nameField.locator('img.textarea__content__controls-img');
  }

  /**
   * Находит поле ввода имени (видно после нажатия карандаша).
   * @returns Локатор поля ввода.
   */
  get nameInput(): Locator {
    return this.nameField.locator('input');
  }

  /**
   * Находит галочку подтверждения имени.
   * @returns Локатор галочки.
   */
  get nameConfirmButton(): Locator {
    return this.nameField.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Читает состояние поля "Name" в режиме просмотра.
   * @returns Показанный текст и признак подсказки пустого поля.
   */
  async readNameState(): Promise<NameState> {
    await this.waitFor(this.namePreview);
    const text = (await this.namePreview.innerText()).trim();
    const classes = (await this.getAttribute(this.namePreview, 'class')) ?? '';
    return { text, placeholderShown: classes.split(/\s+/u).includes('placeholder') };
  }

  /**
   * Читает сохранённое имя: пустая строка, если поле показывает подсказку "Enter name".
   * @returns Имя пользователя.
   */
  async readName(): Promise<string> {
    const state = await this.readNameState();
    return state.placeholderShown ? '' : state.text;
  }

  /**
   * Шаг 1: нажимает карандаш рядом с "Name" и дожидается поля ввода.
   */
  async clickNamePencil(): Promise<void> {
    await this.click(this.namePencil);
    await this.waitFor(this.nameInput);
  }

  /**
   * Шаг 2: вводит имя в поле "Name".
   * @param value Имя (пустая строка очищает поле).
   */
  async fillName(value: string): Promise<void> {
    await this.fill(this.nameInput, value);
  }

  /**
   * Шаг 3: подтверждает имя галочкой и дожидается сохранения и режима просмотра.
   */
  async confirmName(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.url().includes(data.saveUserPath) && response.request().method() === 'POST',
      { timeout: data.saveTimeoutMs },
    );
    await this.click(this.nameConfirmButton);
    await test.step(`Дождаться сохранения имени [запрос=${data.saveUserPath}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Сохранение имени: HTTP ${response.status()}`);
      await this.nameInput.waitFor({ state: 'hidden', timeout: data.saveTimeoutMs });
    });
  }

  /**
   * Сохраняет имя карандашом, вводом и галочкой, затем открывает экран заново: следующее
   * сохранение без перезагрузки отправляет устаревшую версию пользователя и падает.
   * @param value Имя (пустая строка очищает поле).
   */
  async saveNameAndReload(value: string): Promise<void> {
    await this.clickNamePencil();
    await this.fillName(value);
    await this.confirmName();
    await this.loadLoginInfoAgain();
  }

  /**
   * Выполняет Preconditions: вход техником A, "Login info", исходное имя записано,
   * заполненное поле очищено (отображается "Enter name").
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openLoginInfo();
    this.originalName = await this.readName();
    if (this.originalName === '') return;
    await this.saveNameAndReload('');
    await test.step(`Дождаться пустого поля имени [подсказка=${data.emptyPlaceholder}]`, async () => {
      const state = await this.readNameState();
      if (!state.placeholderShown || state.text !== data.emptyPlaceholder) {
        throw new Error(`Поле "Name" не очищено: ${state.text}`);
      }
    });
  }

  /**
   * Cleanup: возвращает записанное исходное имя (пустое — очищает поле).
   */
  async restoreName(): Promise<void> {
    if (this.originalName === null) return;
    await this.loadLoginInfoAgain();
    if ((await this.readName()) === this.originalName) return;
    await this.clickNamePencil();
    await this.fillName(this.originalName);
    await this.confirmName();
  }

  /**
   * Сценарий AA-901016-001: карандаш → "AA-901016 name" → галочка изменяет имя.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 3.1.
   */
  static async checkNameChanged({
    loginInfoNamePage: page,
    expectedResult,
  }: LoginInfoNameFixtures): Promise<void> {
    // Шаг 1: значок карандаша рядом с "Name".
    await page.clickNamePencil();
    // Шаг 2: ввести "AA-901016 name".
    await page.fillName(data.newName);
    // Шаг 3: подтвердить галочкой.
    await page.confirmName();
    // 3.1: в поле "Name" отображается "AA-901016 name".
    const state = await page.readNameState();
    await page.checkDeepEqual(
      state,
      { text: data.newName, placeholderShown: false },
      `3.1 В поле "Name" отображается "${data.newName}"`,
      expectedResult,
    );
  }
}
