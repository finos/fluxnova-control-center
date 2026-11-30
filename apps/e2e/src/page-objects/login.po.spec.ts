import { describe, expect, it, vi } from 'vitest';
import { LoginPage } from './login.po';
import type { Locator, Page, Response } from '@playwright/test';

vi.mock('./base-page.po', () => ({
  BasePage: class {
    constructor(protected readonly page: Page) {}

    async goto(path = './') {
      await this.page.goto(path);
    }
  },
}));

function createLoginPage() {
  const submit = { click: vi.fn<Locator['click']>().mockResolvedValue(undefined) };
  const staySignedIn = { click: vi.fn<Locator['click']>().mockResolvedValue(undefined) };
  const nextStep = { waitFor: vi.fn<Locator['waitFor']>().mockResolvedValue(undefined) };
  const nextStepLocator = Object.assign({} as Locator, nextStep);
  const passwordError = {
    isVisible: vi.fn<Locator['isVisible']>().mockResolvedValue(false),
    innerText: vi.fn<Locator['innerText']>().mockResolvedValue('Your account or password is incorrect.'),
    or: vi.fn<Locator['or']>().mockReturnValue(
      Object.assign({} as Locator, {
        first: () => nextStepLocator,
      }),
    ),
  };
  const passwordErrorLocator = Object.assign({} as Locator, passwordError);
  const input = { fill: vi.fn<Locator['fill']>().mockResolvedValue(undefined) };
  const submitLocator = Object.assign({} as Locator, submit);
  const inputLocator = Object.assign({} as Locator, input);
  const waitForResponse = vi.fn<Page['waitForResponse']>().mockResolvedValue({} as Response);
  const page = Object.assign({} as Page, {
    goto: vi.fn<Page['goto']>().mockResolvedValue(null),
    waitForResponse,
    locator: vi.fn<Page['locator']>((selector) => {
      if (selector === '#passwordError:visible') return passwordErrorLocator;
      return selector.includes('submit') || selector.includes('id="login"') ? submitLocator : inputLocator;
    }),
    getByRole: vi.fn<Page['getByRole']>((role) =>
      role === 'button' ? Object.assign({} as Locator, staySignedIn) : inputLocator,
    ),
  });
  return { loginPage: new LoginPage(page), submit, staySignedIn, nextStep, passwordError, waitForResponse };
}

describe('LoginPage', () => {
  it('waits for application authentication before completing SSO login', async () => {
    const { loginPage, submit, staySignedIn, nextStep, waitForResponse } = createLoginPage();
    let finishAuthentication!: (response: Response) => void;
    waitForResponse.mockResolvedValueOnce({} as Response).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishAuthentication = resolve;
        }),
    );
    const completed = vi.fn();
    const login = loginPage.loginSSO('designer@example.com', 'test-password').then(completed);

    await vi.waitFor(() => expect(staySignedIn.click).toHaveBeenCalledOnce());
    expect(submit.click).toHaveBeenCalledTimes(2);
    expect(completed).not.toHaveBeenCalled();
    expect(waitForResponse.mock.invocationCallOrder[0]).toBeLessThan(submit.click.mock.invocationCallOrder[0]);
    expect(nextStep.waitFor.mock.invocationCallOrder[0]).toBeLessThan(staySignedIn.click.mock.invocationCallOrder[0]);
    expect(waitForResponse.mock.invocationCallOrder[1]).toBeLessThan(staySignedIn.click.mock.invocationCallOrder[0]);

    finishAuthentication({} as Response);
    await login;
    expect(completed).toHaveBeenCalledOnce();
  });

  it('reports the original password error without submitting the cleared password form again', async () => {
    const { loginPage, submit, staySignedIn, passwordError, waitForResponse } = createLoginPage();
    passwordError.isVisible.mockResolvedValue(true);

    await expect(loginPage.loginSSO('designer@example.com', 'test-password')).rejects.toThrow(
      'SSO sign-in failed: Your account or password is incorrect.',
    );

    expect(submit.click).toHaveBeenCalledTimes(2);
    expect(staySignedIn.click).not.toHaveBeenCalled();
    expect(waitForResponse).toHaveBeenCalledOnce();
  });

  it('registers the authentication wait before submitting manual login', async () => {
    const { loginPage, submit, waitForResponse } = createLoginPage();
    await loginPage.loginManual('designer@example.com', 'test-password');
    expect(waitForResponse.mock.invocationCallOrder[0]).toBeLessThan(submit.click.mock.invocationCallOrder[0]);
  });

  it.each([
    ['https://login.example.com/login', 'GET', 200, false],
    ['https://app.example.com/fix-cicd/api/callback', 'GET', 302, false],
    ['https://app.example.com/fix-cicd/api/auth', 'GET', 401, false],
    ['https://app.example.com/fix-cicd/api/auth', 'POST', 200, false],
    ['https://app.example.com/fix-cicd/api/auth', 'GET', 200, true],
    ['https://app.example.com/api/auth', 'GET', 200, true],
  ])('checks authentication response %s %s %i', async (url, method, status, authenticated) => {
    const { loginPage, waitForResponse } = createLoginPage();
    await loginPage.loginComplete();
    const [predicate] = waitForResponse.mock.calls[0];
    if (typeof predicate !== 'function') throw new Error('Expected a response predicate');
    const response = {
      url: () => url,
      status: () => status,
      request: () => ({ method: () => method }),
    };
    expect(await predicate(response as Response)).toBe(authenticated);
  });
});
