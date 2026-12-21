import type { CognitoAuthError, SignInNextStep, SignInOutput } from "amazon-cognito-identity-js";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getAuthClient, getIdleTime, getToken, readUser, signIn, type User } from "./client";
import { useIdle } from "./idle";

export interface AuthProps extends User {
  loggedIn: boolean;
}

/** These never reject. When something fails they give `null` or `false`, and `error` says why. */
export interface AuthActions {
  /** Gives the user, or `null` if it failed or `nextStep` has to be answered first. */
  login: (username: string, password: string) => Promise<User | null>;
  /** Answers `nextStep`: an MFA code, a new password, or a choice. */
  confirmLogin: (answer: string, userAttributes?: Record<string, string>) => Promise<User | null>;
  logout: () => Promise<boolean>;
  signup: (email: string, username: string, password: string) => Promise<boolean>;
  confirmSignup: (username: string, code: string) => Promise<boolean>;
  /** Sends the sign-up code again. */
  resendCode: (username: string) => Promise<boolean>;
  /** Sends a code for `resetPassword`. */
  forgotPassword: (username: string) => Promise<boolean>;
  resetPassword: (username: string, code: string, password: string) => Promise<boolean>;
}

export interface UseAuthProps extends AuthActions {
  user: AuthProps;
  getCurrentUser: () => User | null;
  /** A valid token for API calls, refreshed if needed. `null` when signed out. */
  getToken: typeof getToken;
  /** True until the stored session is checked, and while an action runs. */
  isLoading: () => boolean;
  isIdle: () => boolean;
  /** What Cognito needs before the user is signed in, or `null`. */
  nextStep: SignInNextStep | null;
  /** The last error message. */
  error: string | null;
  /** The last error's name, for example `"NotAuthorizedException"`, for your own or translated messages. */
  errorCode: string | null;
}

const SIGNED_OUT: AuthProps = { loggedIn: false, username: null, token: null, expire: null };

// Cognito reports these two as steps, but 2.x reported them as errors.
const STEP_ERRORS: Partial<Record<SignInNextStep["signInStep"], [name: string, message: string]>> = {
  CONFIRM_SIGN_UP: ["UserNotConfirmedException", "User is not confirmed."],
  RESET_PASSWORD: ["PasswordResetRequiredException", "Password reset required for the user"],
};

// A failed refresh with one of these ended the session. After any other failure, such as no network, it goes on.
const SESSION_ENDED = new Set([
  "NotAuthorizedException",
  "PasswordResetRequiredException",
  "RefreshTokenReuseException",
  "TokenRevokedException",
  "UserNotConfirmedException",
  "UserNotFoundException",
  "UserUnAuthenticatedException",
]);

export const AuthContext = createContext<UseAuthProps | null>(null);

export function useAuth(): UseAuthProps {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth() needs <ReactCognitoAuthProvider> above it");
  return value;
}

export function ReactCognitoAuthProvider({ children }: { children?: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<Pick<CognitoAuthError, "name" | "message"> | null>(null);
  const [nextStep, setNextStep] = useState<SignInNextStep | null>(null);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(0);
  const [idle, setIdle] = useIdle(getIdleTime());
  const reads = useRef(0);

  const { actions, sync, end } = useMemo(() => {
    const show = (next: User | null) => setUser((now) => (now?.token === next?.token ? now : next));

    // Reads are async, so only the latest one counts.
    const sync = async () => {
      const read = ++reads.current;
      const next = await readUser();
      if (read === reads.current) show(next);
      return next;
    };
    const end = () => {
      reads.current++;
      show(null);
    };

    async function run<T, F>(action: () => Promise<T>, failed: F): Promise<T | F> {
      setRunning((count) => count + 1);
      try {
        const result = await action();
        setError(null);
        return result;
      } catch (error) {
        setError(error as Error);
        return failed;
      } finally {
        setRunning((count) => count - 1);
      }
    }
    const attempt = (action: () => Promise<unknown>) => run(() => action().then(() => true), false);

    const finishLogin = async ({ isSignedIn, nextStep }: SignInOutput) => {
      setNextStep(isSignedIn ? null : nextStep);
      if (isSignedIn) {
        setIdle(false);
        return sync();
      }
      const [name, message] = STEP_ERRORS[nextStep.signInStep] ?? [];
      if (name) throw Object.assign(new Error(message), { name });
      return null;
    };

    const actions: AuthActions = {
      login: (username, password) =>
        run(() => {
          setNextStep(null);
          return signIn(username, password).then(finishLogin);
        }, null),
      confirmLogin: (challengeResponse, userAttributes) =>
        run(
          async () =>
            finishLogin(
              await getAuthClient().confirmSignIn({ challengeResponse, options: { userAttributes } }),
            ),
          null,
        ),
      logout: () =>
        attempt(async () => {
          await getAuthClient().signOut();
          setNextStep(null);
          end();
        }),
      signup: (email, username, password) =>
        attempt(async () =>
          getAuthClient().signUp({ username, password, options: { userAttributes: { email } } }),
        ),
      confirmSignup: (username, confirmationCode) =>
        attempt(async () => getAuthClient().confirmSignUp({ username, confirmationCode })),
      resendCode: (username) => attempt(async () => getAuthClient().resendSignUpCode({ username })),
      forgotPassword: (username) => attempt(async () => getAuthClient().resetPassword({ username })),
      resetPassword: (username, confirmationCode, newPassword) =>
        attempt(async () =>
          getAuthClient().confirmResetPassword({ username, confirmationCode, newPassword }),
        ),
    };
    return { actions, sync, end };
  }, [setIdle]);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    const update = () => sync().catch(setError);
    try {
      // Also reports what other tabs, and login() and logout() outside React, do.
      unsubscribe = getAuthClient().listen((payload) => {
        if (payload.event === "signedOut") end();
        // Reading the session here would try the refresh again, and again.
        else if (payload.event !== "tokenRefresh_failure") update();
        else if (SESSION_ENDED.has(payload.data.error?.name ?? "")) end();
      });
      update().finally(() => setReady(true));
    } catch (error) {
      setError(error as Error);
      setReady(true);
    }
    return unsubscribe;
  }, [sync, end]);

  const loading = !ready || running > 0;
  const value = useMemo<UseAuthProps>(
    () => ({
      ...actions,
      getToken,
      user: user ? { ...user, loggedIn: true } : SIGNED_OUT,
      getCurrentUser: () => user,
      isLoading: () => loading,
      isIdle: () => idle,
      nextStep,
      error: error?.message ?? null,
      errorCode: error?.name ?? null,
    }),
    [actions, user, loading, idle, nextStep, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
