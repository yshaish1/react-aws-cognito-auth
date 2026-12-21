import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import {
  getAuthClient,
  getToken,
  login,
  logout,
  ReactCognitoAuthConfig,
  ReactCognitoAuthProvider,
  type UseAuthProps,
  useAuth,
} from "../src";
import { failure, fakeCognito, POOL, reset, storeSession, tokens } from "./cognito";

let auth: UseAuthProps;
let renders = 0;
let loading: boolean[] = [];
function Probe() {
  auth = useAuth();
  renders++;
  loading.push(auth.isLoading());
  return null;
}
const mount = () =>
  render(
    <StrictMode>
      <ReactCognitoAuthProvider>
        <Probe />
      </ReactCognitoAuthProvider>
    </StrictMode>,
  );
const ready = () => expect.poll(() => auth.isLoading()).toBe(false);

beforeEach(() => reset());

// The 2.x contract. Breaking one of these needs a major version.

test("starts loading, then is signed out", async () => {
  fakeCognito({});
  await mount();
  await ready();
  expect(auth.getCurrentUser()).toBeNull();
  expect(auth.user).toEqual({ loggedIn: false, username: null, token: null, expire: null });
  expect(auth.error).toBeNull();
});

test("keeps people signed in after the update from 2.x", async () => {
  const calls = fakeCognito({});
  const session = storeSession();
  await mount();
  await ready();
  expect(auth.getCurrentUser()).toMatchObject({ username: "yossi", token: session.IdToken });
  expect(auth.getCurrentUser()!.expire).toBeGreaterThan(Date.now() / 1000);
  expect(auth.user).toMatchObject({ loggedIn: true, claims: { email: "yossi@example.com" } });
  expect(calls).toEqual([]);
});

test("login and logout", async () => {
  const session = tokens();
  const calls = fakeCognito({ InitiateAuth: { AuthenticationResult: session } });
  await mount();
  await ready();
  loading = [];
  expect(await auth.login("yossi", "secret")).toMatchObject({ username: "yossi", token: session.IdToken });
  await ready();
  expect(loading).toContain(true);
  expect(calls[0]!.body).toMatchObject({
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: "yossi", PASSWORD: "secret" },
  });
  expect(auth.user.loggedIn).toBe(true);

  expect(await auth.logout()).toBe(true);
  await expect.poll(() => auth.getCurrentUser()).toBeNull();
  expect(Object.keys(localStorage).filter((key) => key.includes("Token"))).toEqual([]);
});

test("a failed login sets the error and does not reject", async () => {
  fakeCognito({ InitiateAuth: failure("NotAuthorizedException", "Incorrect username or password.") });
  await mount();
  await ready();
  expect(await auth.login("yossi", "wrong")).toBeNull();
  await expect.poll(() => auth.error).toBe("Incorrect username or password.");
  expect(auth.errorCode).toBe("NotAuthorizedException");
  expect(auth.isLoading()).toBe(false);

  fakeCognito({ InitiateAuth: { AuthenticationResult: tokens() } });
  await auth.login("yossi", "right");
  await expect.poll(() => auth.error).toBeNull();
});

test("an unconfirmed user is an error, as in 2.x, and a step", async () => {
  fakeCognito({ InitiateAuth: failure("UserNotConfirmedException", "User is not confirmed.") });
  await mount();
  await ready();
  expect(await auth.login("yossi", "secret")).toBeNull();
  await expect.poll(() => auth.errorCode).toBe("UserNotConfirmedException");
  expect(auth.nextStep).toEqual({ signInStep: "CONFIRM_SIGN_UP" });
});

test("sign-up and password reset send the right values", async () => {
  const calls = fakeCognito({ SignUp: { UserConfirmed: false, UserSub: "1" } });
  await mount();
  await ready();
  expect(await auth.signup("a@example.com", "yossi", "secret")).toBe(true);
  expect(await auth.resendCode("yossi")).toBe(true);
  expect(await auth.confirmSignup("yossi", "111")).toBe(true);
  expect(await auth.forgotPassword("yossi")).toBe(true);
  expect(await auth.resetPassword("yossi", "222", "newer")).toBe(true);
  expect(calls.map((call) => call.operation)).toEqual([
    "SignUp",
    "ResendConfirmationCode",
    "ConfirmSignUp",
    "ForgotPassword",
    "ConfirmForgotPassword",
  ]);
  expect(calls[0]!.body).toMatchObject({
    Username: "yossi",
    Password: "secret",
    UserAttributes: [{ Name: "email", Value: "a@example.com" }],
  });
  expect(calls[2]!.body).toMatchObject({ Username: "yossi", ConfirmationCode: "111" });
  expect(calls[4]!.body).toMatchObject({ ConfirmationCode: "222", Password: "newer" });
});

test("login over an existing session replaces it", async () => {
  storeSession();
  fakeCognito({ InitiateAuth: { AuthenticationResult: tokens("dana") } });
  await mount();
  await ready();
  expect(await auth.login("dana", "secret")).toMatchObject({ username: "dana" });
  await expect.poll(() => auth.user.username).toBe("dana");
});

// New in 3.

test("login with an MFA code", async () => {
  const calls = fakeCognito({
    InitiateAuth: { ChallengeName: "SOFTWARE_TOKEN_MFA", Session: "s", ChallengeParameters: {} },
    RespondToAuthChallenge: (body) =>
      body.ChallengeResponses.SOFTWARE_TOKEN_MFA_CODE === "123456"
        ? { AuthenticationResult: tokens() }
        : failure("CodeMismatchException", "Invalid code"),
  });
  await mount();
  await ready();
  expect(await auth.login("yossi", "secret")).toBeNull();
  await expect.poll(() => auth.nextStep?.signInStep).toBe("CONFIRM_SIGN_IN_WITH_TOTP_CODE");
  expect(auth.error).toBeNull();
  expect(await auth.confirmLogin("000000")).toBeNull();
  await expect.poll(() => auth.errorCode).toBe("CodeMismatchException");
  expect(auth.nextStep).not.toBeNull();
  expect(await auth.confirmLogin("123456")).toMatchObject({ username: "yossi" });
  await expect.poll(() => auth.nextStep).toBeNull();
  expect(auth.user.loggedIn).toBe(true);
  expect(calls).toHaveLength(3);
});

test("getToken refreshes an expired token once and updates the user", async () => {
  storeSession(tokens("yossi", -10));
  const next = tokens();
  const calls = fakeCognito({
    InitiateAuth: { AuthenticationResult: next },
    GetTokensFromRefreshToken: { AuthenticationResult: next },
  });
  await mount();
  await ready();
  expect(await Promise.all([auth.getToken(), getToken("access")])).toEqual([next.IdToken, next.AccessToken]);
  expect(auth.getCurrentUser()!.token).toBe(next.IdToken);
  expect(calls).toHaveLength(1);
});

test("a rejected refresh signs out, and does not loop", async () => {
  storeSession(tokens("yossi", 120));
  const rejected = failure("NotAuthorizedException", "Refresh Token has been revoked");
  const calls = fakeCognito({ InitiateAuth: rejected, GetTokensFromRefreshToken: rejected });
  await mount();
  await expect.poll(() => auth.user.loggedIn).toBe(true);
  await getAuthClient().fetchAuthSession({ forceRefresh: true });
  await expect.poll(() => auth.user.loggedIn).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(calls).toHaveLength(1);
  expect(await getToken()).toBeNull();
});

test("a refresh that fails for another reason keeps the session, and does not loop", async () => {
  storeSession(tokens("yossi", 30));
  const broken = failure("InvalidParameterException", "Try later");
  const calls = fakeCognito({ InitiateAuth: broken, GetTokensFromRefreshToken: broken });
  await mount();
  await ready();
  expect(auth.user.loggedIn).toBe(true);
  const { length } = calls;
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(calls).toHaveLength(length);
});

test("login and logout outside React update the hook", async () => {
  fakeCognito({ InitiateAuth: { AuthenticationResult: tokens() } });
  await mount();
  await ready();
  expect(await login("yossi", "secret")).toMatchObject({ username: "yossi" });
  await expect.poll(() => auth.user.loggedIn).toBe(true);
  await logout();
  await expect.poll(() => auth.user.loggedIn).toBe(false);
});

test("login outside React rejects", async () => {
  fakeCognito({ InitiateAuth: failure("NotAuthorizedException", "No") });
  await expect(login("yossi", "wrong")).rejects.toThrow("No");
  fakeCognito({
    InitiateAuth: { ChallengeName: "SOFTWARE_TOKEN_MFA", Session: "s", ChallengeParameters: {} },
  });
  await expect(login("yossi", "secret")).rejects.toThrow("CONFIRM_SIGN_IN_WITH_TOTP_CODE");
});

test("configuring again with the same values keeps the client", () => {
  const client = getAuthClient();
  ReactCognitoAuthConfig({ ...POOL });
  expect(getAuthClient()).toBe(client);
});

test("idle after no activity, stays idle, and login ends it", async () => {
  reset({ idleTime: 400 });
  fakeCognito({ InitiateAuth: { AuthenticationResult: tokens() } });
  await mount();
  await ready();
  for (let i = 0; i < 6; i++) {
    window.dispatchEvent(new Event("keydown"));
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect(auth.isIdle()).toBe(false);
  await expect.poll(() => auth.isIdle()).toBe(true);
  window.dispatchEvent(new Event("keydown"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(auth.isIdle()).toBe(true);
  await auth.login("yossi", "secret");
  await expect.poll(() => auth.isIdle()).toBe(false);
});

test("activity does not render again", async () => {
  fakeCognito({});
  await mount();
  await ready();
  const before = renders;
  for (let i = 0; i < 50; i++) window.dispatchEvent(new Event("mousemove"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(renders).toBe(before);
});

test("useAuth without the provider says what is missing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(async () => render(<Probe />)).rejects.toThrow("ReactCognitoAuthProvider");
});
