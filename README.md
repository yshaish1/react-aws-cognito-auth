<div align="center">

# react-aws-cognito-auth

**AWS Cognito login for React, with your own forms.**

One config call, one provider, one hook. No Amplify.

[![npm version](https://img.shields.io/npm/v/react-aws-cognito-auth.svg?style=flat-square&color=ff8a3d)](https://www.npmjs.com/package/react-aws-cognito-auth)
[![npm downloads](https://img.shields.io/npm/dm/react-aws-cognito-auth.svg?style=flat-square)](https://www.npmjs.com/package/react-aws-cognito-auth)
[![CI](https://img.shields.io/github/actions/workflow/status/yshaish1/react-aws-cognito-auth/ci.yml?branch=main&style=flat-square)](https://github.com/yshaish1/react-aws-cognito-auth/actions)
[![license](https://img.shields.io/npm/l/react-aws-cognito-auth.svg?style=flat-square)](https://github.com/yshaish1/react-aws-cognito-auth/blob/main/LICENSE)

<img src="https://raw.githubusercontent.com/yshaish1/react-aws-cognito-auth/main/media/demo.svg" width="820" alt="A login form, an MFA code and a signed-in user, next to the three hook calls that do it: login, confirmLogin and getToken" />

[Quick start](#quick-start) · [Recipes](#recipes) · [API](#api) · [Which library?](#which-library) · [Updating from 2.x](#updating-from-2x)

</div>

## Why

- 🎨 **Your design.** You build the forms, the hook does the Cognito part.
- 🪶 **Small.** 2 kB, plus 27 kB for AWS's own Cognito SDK (gzipped).
- 🔑 **Tokens that work.** `getToken()` refreshes an expiring token before you use it.
- 🛡️ **MFA and forced password changes** through one `nextStep`.
- 🔄 **In sync.** Sign out in one tab and the others follow.
- 💤 **Idle detection** for "are you still there?" screens.
- 🧪 **Tested** on React 18 and 19, in Chromium, Firefox and WebKit. Written in TypeScript.

## Quick start

**1. Install**

```bash
npm install react-aws-cognito-auth
```

Needs React 18 or newer.

**2. Wrap your app**

```tsx
// main.tsx
import { createRoot } from "react-dom/client";
import { ReactCognitoAuthConfig, ReactCognitoAuthProvider } from "react-aws-cognito-auth";
import { App } from "./App";

ReactCognitoAuthConfig({
  userPoolId: "eu-west-1_xxxxxxxxx",
  userPoolWebClientId: "xxxxxxxxxxxxxxxxxxxxxxxxxx",
});

createRoot(document.getElementById("root")!).render(
  <ReactCognitoAuthProvider>
    <App />
  </ReactCognitoAuthProvider>,
);
```

**3. Sign in**

```tsx
// App.tsx
import type { FormEvent } from "react";
import { useAuth } from "react-aws-cognito-auth";

export function App() {
  const auth = useAuth();

  if (auth.user.loggedIn) {
    return <button onClick={auth.logout}>Sign out {auth.user.username}</button>;
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    auth.login(String(form.get("username")), String(form.get("password")));
  };

  return (
    <form onSubmit={submit}>
      <input name="username" autoComplete="username" required />
      <input name="password" type="password" autoComplete="current-password" required />
      <button disabled={auth.isLoading()}>Sign in</button>
      {auth.error && <p role="alert">{auth.error}</p>}
    </form>
  );
}
```

> [!IMPORTANT]
> In Cognito, use an app client **without a client secret**, and enable the `ALLOW_USER_PASSWORD_AUTH` flow. For a new app, prefer `ALLOW_USER_SRP_AUTH` with `authFlowType: "USER_SRP_AUTH"`: the password is then never sent.

## Recipes

### Call your API

```ts
import { getToken } from "react-aws-cognito-auth";

const response = await fetch("/api/orders", {
  headers: { Authorization: `Bearer ${await getToken()}` },
});
```

`getToken` works outside React too, for example in an Axios interceptor. Ask for a token before each request instead of keeping one, because they expire. Always verify it on your server, for example with [aws-jwt-verify](https://github.com/awslabs/aws-jwt-verify).

### MFA and new passwords

When Cognito needs more than a password, `login()` gives `null` and `nextStep` says what is missing. Answer it with `confirmLogin()`.

```tsx
import { useAuth } from "react-aws-cognito-auth";

function NextStep() {
  const { nextStep, confirmLogin } = useAuth();

  switch (nextStep?.signInStep) {
    case "CONFIRM_SIGN_IN_WITH_TOTP_CODE":
    case "CONFIRM_SIGN_IN_WITH_SMS_CODE":
    case "CONFIRM_SIGN_IN_WITH_EMAIL_CODE":
      return <CodeForm onSubmit={(code) => confirmLogin(code)} />;
    case "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED":
      return <NewPasswordForm onSubmit={(password) => confirmLogin(password)} />;
    default:
      return null;
  }
}
```

AWS lists [every step and how to answer it](https://github.com/aws/amazon-cognito-identity-js#multi-step-sign-in).

### Sign up

```ts
await auth.signup("dana@example.com", "dana", password); // Cognito sends a code
await auth.confirmSignup("dana", code);
await auth.login("dana", password);
```

### Forgot password

```ts
await auth.forgotPassword("dana"); // Cognito sends a code
await auth.resetPassword("dana", code, newPassword);
```

### Your own error messages

```tsx
const messages: Record<string, string> = {
  NotAuthorizedException: "Wrong username or password.",
  UserNotConfirmedException: "Check your email for a code first.",
  TooManyRequestsException: "Too many tries. Wait a minute.",
};

const message = auth.errorCode && (messages[auth.errorCode] ?? auth.error);
```

### Show things by group

```ts
const groups = (auth.user.claims?.["cognito:groups"] ?? []) as string[];
const isAdmin = groups.includes("admin");
```

This only hides things on screen. Check the group on your server too.

### Are you still there?

```tsx
if (auth.isIdle()) return <StillThere onContinue={() => location.reload()} />;
```

### Passkeys, MFA setup, user attributes

`getAuthClient()` gives you AWS's [`CognitoAuth`](https://github.com/aws/amazon-cognito-identity-js) client for everything else.

```ts
import { getAuthClient } from "react-aws-cognito-auth";

await getAuthClient().updatePassword({ oldPassword, newPassword });
```

## API

### `ReactCognitoAuthConfig(options)`

| Option | Default | |
| --- | --- | --- |
| `userPoolId` | | Required |
| `userPoolWebClientId` | | Required. The app client ID |
| `region` | From `userPoolId` | |
| `authFlowType` | `"USER_PASSWORD_AUTH"` | Must be enabled on the app client |
| `idleTime` | `3600000` (1 hour) | Milliseconds without activity until `isIdle()` is true |
| `tokenStorage` | `localStorage` | An object with async `getItem`, `setItem` and `removeItem` |
| `endpoint` | AWS | A proxy or a local test server |

### `useAuth()`

| State | |
| --- | --- |
| `user` | `{ loggedIn, username, token, expire, claims }`. `claims` holds the email, groups and more |
| `getCurrentUser()` | The user, or `null` |
| `isLoading()` | True until the stored session is checked, and while an action runs |
| `isIdle()` | True after `idleTime` without activity. Stays true until the next login |
| `error`, `errorCode` | The last error's message and name |
| `nextStep` | What Cognito needs before the user is signed in, or `null` |

| Action | |
| --- | --- |
| `login(username, password)` | Gives the user, or `null` |
| `confirmLogin(answer, userAttributes?)` | Answers `nextStep`. Gives the user, or `null` |
| `logout()` | |
| `signup(email, username, password)` | |
| `confirmSignup(username, code)` | |
| `resendCode(username)` | Sends the sign-up code again |
| `forgotPassword(username)` | Sends a reset code |
| `resetPassword(username, code, password)` | |
| `getToken(type?)` | `"id"` (default) or `"access"`. `null` when signed out |

**Actions never reject.** When one fails it gives `null` or `false`, and `error` says why. Only `getToken()` can reject: when it needs a refresh and Cognito can't be reached.

### Outside React

`login`, `logout`, `getToken` and `getAuthClient` can be imported and used anywhere in the browser. The hook updates by itself. Unlike the hook's actions, these reject when they fail.

## Which library?

| | This one | [aws-amplify](https://github.com/aws-amplify/amplify-js) | [react-oidc-context](https://github.com/authts/react-oidc-context) |
| --- | --- | --- | --- |
| Your own login form | ✅ | ✅ | ❌ |
| Cognito's hosted login page, Google and Apple login | ❌ | ✅ | ✅ |
| Ready-made React hook | ✅ | In a separate UI package | ✅ |
| Other AWS services | ❌ | ✅ | ❌ |
| Size of the auth part, gzipped | 29 kB | 44 kB | 19 kB |

Sizes measured with esbuild in December 2026, without React.

## Updating from 2.x

```bash
npm install react-aws-cognito-auth@3
```

The function names and arguments are the same, and people stay signed in. A few details changed, for example if your app also uses Amplify directly. See the [changelog](https://github.com/yshaish1/react-aws-cognito-auth/blob/main/CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](https://github.com/yshaish1/react-aws-cognito-auth/blob/main/CONTRIBUTING.md) has the setup.

## License

MIT © [Yossi Shaish](https://github.com/yshaish1)
