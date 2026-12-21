<div align="center">

# react-aws-cognito-auth

**AWS Cognito login for React, with your own forms.**

[![npm version](https://img.shields.io/npm/v/react-aws-cognito-auth.svg?style=flat-square)](https://www.npmjs.com/package/react-aws-cognito-auth)
[![npm downloads](https://img.shields.io/npm/dm/react-aws-cognito-auth.svg?style=flat-square)](https://www.npmjs.com/package/react-aws-cognito-auth)
[![CI](https://img.shields.io/github/actions/workflow/status/yshaish1/react-aws-cognito-auth/ci.yml?branch=main&style=flat-square)](https://github.com/yshaish1/react-aws-cognito-auth/actions)

</div>

```tsx
const auth = useAuth();

await auth.login("username", "password");
auth.user.loggedIn; // true
await auth.getToken(); // a valid JWT for your API
```

- **One config call, one provider, one hook.** No Amplify.
- **Small:** 2 kB, plus 27 kB for AWS's own Cognito SDK (gzipped).
- **Tokens that work:** `getToken()` refreshes an expiring token before you use it.
- **MFA and forced password changes** through one `nextStep`.
- **Stays in sync** between tabs, and with `login()` and `logout()` called outside React.
- **Idle detection**, for "are you still there?" screens.

Using Cognito's hosted login page instead of your own form? [react-oidc-context](https://github.com/authts/react-oidc-context) fits better.

## Install

```bash
npm install react-aws-cognito-auth
```

Needs React 18 or newer.

In Cognito, use an app client **without a client secret**, and enable the `ALLOW_USER_PASSWORD_AUTH` flow.

## Setup

```tsx
import { ReactCognitoAuthConfig, ReactCognitoAuthProvider } from "react-aws-cognito-auth";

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

| Option | Default | |
| --- | --- | --- |
| `userPoolId` | | Required |
| `userPoolWebClientId` | | Required. The app client ID |
| `region` | From `userPoolId` | |
| `authFlowType` | `"USER_PASSWORD_AUTH"` | `"USER_SRP_AUTH"` never sends the password. Recommended for new apps; enable `ALLOW_USER_SRP_AUTH` on the app client |
| `idleTime` | `3600000` (1 hour) | Milliseconds without activity until `isIdle()` is true |
| `tokenStorage` | `localStorage` | An object with async `getItem`, `setItem` and `removeItem` |
| `endpoint` | AWS | A proxy or a local test server |

## Login form

```tsx
import { useAuth } from "react-aws-cognito-auth";

function Login() {
  const auth = useAuth();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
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

## useAuth()

| State | |
| --- | --- |
| `user` | `{ loggedIn, username, token, expire, claims }`. `claims` holds the email, groups and more |
| `getCurrentUser()` | The user, or `null` |
| `isLoading()` | True until the stored session is checked, and while an action runs |
| `isIdle()` | True after `idleTime` without activity. Stays true until the next login |
| `error`, `errorCode` | The last error's message and name, such as `"NotAuthorizedException"`. Use the name for translated messages |
| `nextStep` | What Cognito needs before the user is signed in, or `null` |

| Action | |
| --- | --- |
| `login(username, password)` | Gives the user, or `null` |
| `confirmLogin(answer)` | Answers `nextStep` |
| `logout()` | |
| `signup(email, username, password)` | |
| `confirmSignup(username, code)` | |
| `resendCode(username)` | Sends the sign-up code again |
| `forgotPassword(username)` | Sends a reset code |
| `resetPassword(username, code, password)` | |
| `getToken(type?)` | `"id"` (default) or `"access"`. `null` when signed out |

Actions never reject. When one fails it gives `null` or `false`, and `error` says why. The exception is `getToken()`, which rejects when it needs a refresh and Cognito can't be reached.

## Recipes

### Call your API

```ts
import { getToken } from "react-aws-cognito-auth";

const response = await fetch("/api/orders", {
  headers: { Authorization: `Bearer ${await getToken()}` },
});
```

`getToken` also works outside React, for example in an Axios interceptor. Ask for a token before each request instead of keeping one: they expire, after an hour by default.

Always verify the token on your server too, for example with [aws-jwt-verify](https://github.com/awslabs/aws-jwt-verify).

### MFA and new passwords

```tsx
switch (auth.nextStep?.signInStep) {
  case "CONFIRM_SIGN_IN_WITH_TOTP_CODE":
  case "CONFIRM_SIGN_IN_WITH_SMS_CODE":
    return <CodeForm onSubmit={(code) => auth.confirmLogin(code)} />;
  case "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED":
    return <NewPasswordForm onSubmit={(password) => auth.confirmLogin(password)} />;
}
```

[All the steps](https://github.com/aws/amazon-cognito-identity-js#multi-step-sign-in), and how to answer them.

### Idle

```tsx
if (auth.isIdle()) return <StillThere onContinue={() => location.reload()} />;
```

### Everything else

`getAuthClient()` gives you AWS's [`CognitoAuth`](https://github.com/aws/amazon-cognito-identity-js) client, for passkeys, MFA setup, user attributes and changing a password.

```ts
import { getAuthClient } from "react-aws-cognito-auth";

await getAuthClient().updatePassword({ oldPassword, newPassword });
```

`login()` and `logout()` can also be imported and used outside React. Unlike the hook's, they reject when they fail.

## Updating from 2.x

Your code keeps working and people stay signed in. See the [changelog](https://github.com/yshaish1/react-aws-cognito-auth/blob/main/CHANGELOG.md).

## License

MIT
