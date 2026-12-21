# Changelog

## 3.0.0 (2026-12-21)

A full rewrite on AWS's `amazon-cognito-identity-js` 10. The 2.x API keeps working, and people stay signed in after the update.

### Added

- React 19.
- `getToken()`: a valid ID or access token, refreshed when needed. Also works outside React.
- `nextStep` and `confirmLogin()`: MFA, new passwords and the other sign-in steps.
- `forgotPassword()` and `resendCode()`.
- `errorCode`, and `claims` on the user.
- `getAuthClient()`: AWS's client, for passkeys, MFA setup and user attributes.
- `authFlowType`, `tokenStorage` and `endpoint` options. `region` is now optional.
- The hook follows other tabs, and `login()` and `logout()` called outside React.
- ESM build next to CommonJS.

### Changed

- Amplify, Recoil and react-idle-timer are gone.
- React 18 or newer is a peer dependency. It used to be bundled as a dependency.
- Actions give a result: the user or `null` from `login()`, `true` or `false` from the others. They used to give `undefined`, whatever their types said.
- `isIdle()` goes back to false after a login.
- `useAuth()` without the provider throws an error that says so. It used to return `null`.
- Logging out also revokes the refresh token.
- Amplify is no longer configured for you. If your app also calls Amplify itself, configure it there.

### Fixed

- `user` was always `undefined`.
- The README had the last two arguments of `resetPassword` the wrong way round. The order is `username, code, password`, as in the code.
