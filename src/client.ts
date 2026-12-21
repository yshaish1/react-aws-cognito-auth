import {
  type AuthFlowType,
  CognitoAuth,
  type CognitoAuthError,
  type JwtPayload,
  type StorageAdapter,
} from "amazon-cognito-identity-js";

export interface AuthConfig {
  /** Defaults to the region in `userPoolId`. */
  region?: string;
  userPoolId: string;
  /** The app client ID. The app client must not have a secret. */
  userPoolWebClientId: string;
  /** Milliseconds without activity until `isIdle()` is true. Default: 1 hour. */
  idleTime?: number;
  /** Must be enabled on the app client. `"USER_SRP_AUTH"` never sends the password. Default: `"USER_PASSWORD_AUTH"`. */
  authFlowType?: AuthFlowType;
  /** Where to keep the session. Default: `localStorage`. */
  tokenStorage?: StorageAdapter;
  /** Send requests to a proxy or a local test server instead of AWS. */
  endpoint?: string;
}

export interface User {
  username: string | null;
  /** The ID token as it was last read. For API calls use `getToken()`, which never returns an expired one. */
  token: string | null;
  /** When `token` expires, in seconds since 1970. */
  expire: number | null;
  /** What the ID token says about the user, for example `email` or `cognito:groups`. */
  claims?: JwtPayload;
}

const DEFAULT_IDLE_TIME = 60 * 60 * 1000;

let config: AuthConfig | undefined;
let client: CognitoAuth | undefined;

/** Call once, before the app renders. */
export function ReactCognitoAuthConfig(next: AuthConfig) {
  // Calling it again with the same settings, for example on every render, keeps the client and its listeners.
  const keys = ["region", "userPoolId", "userPoolWebClientId", "endpoint"] as const;
  if (keys.some((key) => config?.[key] !== next[key])) {
    client?.dispose();
    client = undefined;
  }
  config = next;
}

export const getIdleTime = () => config?.idleTime || DEFAULT_IDLE_TIME;

/** AWS's `CognitoAuth` client, for everything `useAuth` does not cover: passkeys, MFA setup, user attributes. */
export function getAuthClient(): CognitoAuth {
  if (!config) throw new Error("Call ReactCognitoAuthConfig() before using react-aws-cognito-auth");
  client ??= new CognitoAuth({
    userPoolId: config.userPoolId,
    clientId: config.userPoolWebClientId,
    region: config.region || undefined,
    endpoint: config.endpoint,
    tokenStorage: config.tokenStorage,
  });
  return client;
}

export async function readUser(): Promise<User | null> {
  const { tokens } = await getAuthClient().fetchAuthSession();
  if (!tokens) return null;
  const { idToken, accessToken } = tokens;
  const { payload } = idToken ?? accessToken;
  return {
    username: String(payload["cognito:username"] ?? accessToken.payload.username),
    token: String(idToken ?? accessToken),
    expire: payload.exp ?? null,
    claims: payload,
  };
}

export async function signIn(username: string, password: string) {
  const auth = getAuthClient();
  const input = {
    username,
    password,
    options: { authFlowType: config?.authFlowType ?? "USER_PASSWORD_AUTH" },
  };
  try {
    return await auth.signIn(input);
  } catch (error) {
    // Signing in over an existing session replaces it, as in 2.x.
    if ((error as CognitoAuthError).name !== "UserAlreadyAuthenticatedException") throw error;
    await auth.signOut();
    return auth.signIn(input);
  }
}

/** Sign in from outside React. Rejects when it fails, or when Cognito needs another step such as an MFA code. */
export async function login(username: string, password: string): Promise<User> {
  const { nextStep } = await signIn(username, password);
  const user = await readUser();
  if (!user) throw new Error(`Cognito needs another step: ${nextStep.signInStep}`);
  return user;
}

/** Sign out from outside React. */
export const logout = () => getAuthClient().signOut();

/**
 * A valid token for API calls, refreshed first if it is about to expire. `null` when signed out.
 * Rejects when a refresh is needed and Cognito can't be reached.
 */
export async function getToken(type: "id" | "access" = "id"): Promise<string | null> {
  const { tokens } = await getAuthClient().fetchAuthSession();
  const token = type === "id" ? tokens?.idToken : tokens?.accessToken;
  return token ? token.toString() : null;
}
