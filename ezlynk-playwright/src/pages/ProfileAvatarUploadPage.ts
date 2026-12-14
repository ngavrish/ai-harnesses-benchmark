import { test, type Locator, type Page } from '@playwright/test';
import { PROFILE_AVATAR_UPLOAD as data } from '../testdata/profileAvatarUpload.js';
import { WebPageObject } from './WebPageObject.js';

type ProfileAvatarUploadFixtures = Parameters<
  Parameters<typeof import('../testdata/profileAvatarUploadFixtures.js').test>[2]
>[0];

/** Сколько ждать затишья сети на экране "Login Information". */
const NETWORK_IDLE_TIMEOUT_MS = 15000;
/** Наблюдаемое состояние аватара: фото в строке "Profile image" и файл аватара в шапке. */
type AvatarState = { profileImageShown: boolean; headerAvatarFile: string | null };

/** Файл изображения, который кейс выбирает через "Upload image". */
export type AvatarFile = { name: string; mimeType: string; sizePx: number };

/** Экран "Login Information" техника: строка "Profile image", "Upload image" и окно "EDIT YOUR AVATAR". */
export class ProfileAvatarUploadPage extends WebPageObject {
  /** true, если фото этого прогона могло быть сохранено (после "Save") — его удаляет Cleanup. */
  protected avatarSubmitted = false;

  /** Файл изображения кейса с меткой прогона; кейсы-наследники подставляют свой файл. */
  protected readonly avatarFile: AvatarFile = data.avatarFile;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку меню пользователя (аватар и email) в правом верхнем углу.
   * @returns Локатор кнопки меню пользователя.
   */
  get userMenuButton(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page.locator('li.menu-list-item a').filter({ hasText: data.menuItem });
  }

  /**
   * Находит заголовок экрана "Login Information".
   * @returns Локатор заголовка.
   */
  get screenTitle(): Locator {
    // В DOM "Login information": регистр букв заголовка задаёт CSS.
    return this.page.getByRole('heading', {
      name: new RegExp(`^\\s*${data.screenTitle}\\s*$`, 'iu'),
    });
  }

  /**
   * Находит блок загрузки фото в строке "Profile image".
   * @returns Локатор блока app-avatar-upload.
   */
  get avatarUpload(): Locator {
    return this.page.locator('app-avatar-upload');
  }

  /**
   * Находит загруженное фото в строке "Profile image" (без фото элемента нет).
   * @returns Локатор контейнера фото.
   */
  get profileImageContainer(): Locator {
    return this.avatarUpload.locator('.image-container');
  }

  /**
   * Находит крестик удаления фото в углу фото профиля (виден при наведении).
   * @returns Локатор крестика.
   */
  get deleteImageIcon(): Locator {
    return this.profileImageContainer.locator('.delete-icon-container');
  }

  /**
   * Находит кнопку "Upload image" рядом с "Profile image".
   * @returns Локатор кнопки.
   */
  get uploadImageButton(): Locator {
    return this.avatarUpload.locator('.upload').filter({ hasText: data.uploadButton });
  }

  /**
   * Находит окно "EDIT YOUR AVATAR" по его заголовку.
   * @returns Локатор заголовка окна.
   */
  get editAvatarModalTitle(): Locator {
    return this.page
      .locator('app-edit-image-modal app-modal-title')
      .filter({ hasText: data.modalTitle });
  }

  /**
   * Находит кнопку "Save" окна "EDIT YOUR AVATAR".
   * @returns Локатор кнопки.
   */
  get editAvatarSaveButton(): Locator {
    return this.page
      .locator('app-edit-image-modal app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.saveButton}\\s*$`, 'u') });
  }

  /**
   * Находит изображение аватара в меню пользователя (шапка).
   * @returns Локатор изображения; без фото его нет.
   */
  get headerAvatarImage(): Locator {
    return this.page.locator('app-user-profile-dropdown app-avatar img.fullSize');
  }

  /**
   * Находит изображение фото в строке "Profile image".
   * @returns Локатор изображения.
   */
  get profileImage(): Locator {
    return this.profileImageContainer.locator('img.fullSize');
  }

  /**
   * Читает учётные данные входа из окружения; кейсы-наследники входят под другой учёткой.
   * @returns Адрес стенда, email, пароль и имя переменной учётки для отчёта.
   */
  protected readCredentials(): {
    baseUrl: string;
    email: string;
    password: string;
    account: string;
  } {
    return { ...data.credentials, account: 'TECH_A_EMAIL' };
  }

  /**
   * Выполняет вход техником A и выбирает портал техника ("Access now"), если открылся выбор портала.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password, account } = this.readCredentials();
    await test.step(`Открыть форму входа [учётная_запись=${account}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Дожидается загруженного экрана "Login Information" со строкой "Profile image".
   */
  async waitForLoginInfo(): Promise<void> {
    await test.step(`Дождаться экрана входа [путь=${data.routes.loginInfo}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.loginInfo, {
        timeout: data.loginTimeoutMs,
      });
      await this.screenTitle.waitFor({ timeout: data.loginTimeoutMs });
      await this.uploadImageButton.waitFor({ timeout: data.loginTimeoutMs });
      // signalr и stripe держат сеть занятой: под нагрузкой тишины может не быть, ждём её недолго и без ошибки.
      await this.page
        .waitForLoadState('networkidle', { timeout: NETWORK_IDLE_TIMEOUT_MS })
        .catch(() => undefined);
    });
  }

  /**
   * Открывает "Login info" из меню пользователя в правом верхнем углу.
   */
  async openLoginInfo(): Promise<void> {
    await test.step(`Дождаться загрузки портала [меню=${data.menuItem}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
      await this.userMenuButton.waitFor({ timeout: data.loginTimeoutMs });
    });
    await this.click(this.userMenuButton);
    await this.click(this.loginInfoMenuItem);
    await this.waitForLoginInfo();
  }

  /**
   * Перезагружает "Login Information": после удаления фото страница держит устаревшую версию
   * пользователя, и следующее сохранение без перезагрузки отвечает 409.
   */
  async loadLoginInfoAgain(): Promise<void> {
    await test.step(`Открыть экран входа повторно [путь=${data.routes.loginInfo}]`, async () => {
      await this.page.reload({ timeout: data.loginTimeoutMs });
    });
    await this.waitForLoginInfo();
  }

  /**
   * Удаляет текущее фото профиля: наведение на фото и крестик в его углу.
   */
  async removeProfileImage(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.url().includes(data.saveUserPath) && response.request().method() === 'POST',
      { timeout: data.saveTimeoutMs },
    );
    await this.hover(this.profileImageContainer);
    await this.click(this.deleteImageIcon);
    await test.step(`Дождаться удаления фото [запрос=${data.saveUserPath}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Удаление фото: HTTP ${response.status()}`);
      await this.profileImageContainer.waitFor({
        state: 'detached',
        timeout: data.saveTimeoutMs,
      });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, "Login info" из меню пользователя, фото профиля не загружено.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openLoginInfo();
    if ((await this.profileImageContainer.count()) === 0) return;
    // Фото оставил другой прогон: по Preconditions фото сейчас не загружено.
    await this.removeProfileImage();
    await this.loadLoginInfoAgain();
    await this.waitFor(this.profileImageContainer, 'detached');
  }

  /**
   * Строит PNG-изображение кейса в браузере (canvas), без файлов в репозитории.
   * @returns Содержимое PNG-файла.
   */
  async buildAvatarImage(): Promise<Buffer> {
    const base64 =
      await test.step(`Выполнить отрисовку изображения [файл=${this.avatarFile.name}]`, () =>
        this.page.evaluate((size) => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas 2D недоступен');
          context.fillStyle = '#1f8a70';
          context.fillRect(0, 0, size, size);
          context.fillStyle = '#ffffff';
          context.fillRect(size / 4, size / 4, size / 2, size / 2);
          return canvas.toDataURL('image/png').split(',')[1] ?? '';
        }, this.avatarFile.sizePx));
    return Buffer.from(base64, 'base64');
  }

  /**
   * Шаги 1–2: нажимает "Upload image" и выбирает файл изображения кейса.
   */
  async selectAvatarFile(): Promise<void> {
    const buffer = await this.buildAvatarImage();
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.loginTimeoutMs });
    await this.click(this.uploadImageButton);
    await test.step(`Выбрать файл изображения [файл=${this.avatarFile.name}]`, async () => {
      const fileChooser = await chooser;
      await fileChooser.setFiles({
        name: this.avatarFile.name,
        mimeType: this.avatarFile.mimeType,
        buffer,
      });
    });
    await this.waitFor(this.editAvatarModalTitle);
  }

  /**
   * Шаг 3: нажимает "Save" в окне "EDIT YOUR AVATAR" и дожидается сохранения фото.
   */
  async saveAvatar(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.url().includes(data.saveUserPath) && response.request().method() === 'POST',
      { timeout: data.saveTimeoutMs },
    );
    this.avatarSubmitted = true;
    await this.click(this.editAvatarSaveButton);
    await test.step(`Дождаться сохранения фото [запрос=${data.saveUserPath}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Сохранение фото: HTTP ${response.status()}`);
      await this.editAvatarModalTitle.waitFor({ state: 'detached', timeout: data.saveTimeoutMs });
    });
  }

  /**
   * Читает имя файла аватара в шапке из адреса изображения (параметр rscd хранилища).
   * @returns Имя файла или null, если фото в шапке нет.
   */
  async readHeaderAvatarFile(): Promise<string | null> {
    if ((await this.headerAvatarImage.count()) === 0) return null;
    const src = await this.getAttribute(this.headerAvatarImage, 'src');
    if (!src?.startsWith('http')) return null;
    const disposition = new URL(src).searchParams.get('rscd') ?? '';
    return /filename=(.+)$/u.exec(disposition)?.[1]?.trim() ?? null;
  }

  /**
   * Читает состояние аватара после сохранения: фото в строке "Profile image" и файл в шапке.
   * @returns Видно ли фото профиля и имя файла аватара в шапке.
   */
  async readAvatarState(): Promise<AvatarState> {
    await this.waitFor(this.profileImage);
    await this.waitFor(this.headerAvatarImage);
    return {
      profileImageShown: await this.profileImage.isVisible(),
      headerAvatarFile: await this.readHeaderAvatarFile(),
    };
  }

  /**
   * Cleanup: удаляет фото, загруженное этим прогоном (наведение на фото и крестик в его углу).
   */
  async removeOwnAvatar(): Promise<void> {
    if (!this.avatarSubmitted) return;
    await this.loadLoginInfoAgain();
    if ((await this.readHeaderAvatarFile()) !== this.avatarFile.name) return;
    await this.removeProfileImage();
    this.avatarSubmitted = false;
  }

  /**
   * Сценарий AA-901014-001: "Upload image" → файл → "Save" добавляет фото профиля.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 3.1.
   */
  static async checkAvatarUploaded({
    profileAvatarUploadPage: page,
    expectedResult,
  }: ProfileAvatarUploadFixtures): Promise<void> {
    // Шаги 1–2: "Upload image" рядом с "Profile image", выбрать файл "AA-901014 avatar.png".
    await page.selectAvatarFile();
    // Шаг 3: "Save" в окне "EDIT YOUR AVATAR".
    await page.saveAvatar();
    // 3.1: фото добавлено и отображается как аватар.
    const state = await page.readAvatarState();
    await page.checkDeepEqual(
      state,
      { profileImageShown: true, headerAvatarFile: data.avatarFile.name },
      '3.1 Фото профиля в строке "Profile image" и аватар в меню пользователя',
      expectedResult,
    );
  }
}
