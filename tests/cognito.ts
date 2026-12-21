import { vi } from "vitest";
import { ReactCognitoAuthConfig } from "../src";

type Reply = Record<string, unknown> | Error;
// biome-ignore lint/suspicious/noExplicitAny: request bodies differ per operation
type Body = Record<string, any>;
type Handler = Reply | ((body: Body) => Reply);

export const POOL = {
  region: "eu-west-1",
  userPoolId: "eu-west-1_test",
  userPoolWebClientId: "client",
};

const encode = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let serial = 0;
export function tokens(username = "yossi", lifetime = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const jwt = (claims: object) =>
    [
      encode({ alg: "none" }),
      encode({ sub: "1", iat: now, exp: now + lifetime, jti: ++serial, ...claims }),
      "x",
    ].join(".");
  return {
    IdToken: jwt({ "cognito:username": username, email: `${username}@example.com`, token_use: "id" }),
    AccessToken: jwt({ username, token_use: "access" }),
    RefreshToken: `refresh-${serial}`,
    ExpiresIn: lifetime,
    TokenType: "Bearer",
  };
}

export const failure = (name: string, message: string) => Object.assign(new Error(message), { name });

/** Answers the SDK's requests. Returns every call it got. */
export function fakeCognito(handlers: Record<string, Handler>) {
  const calls: { operation: string; body: Body }[] = [];
  vi.spyOn(window, "fetch").mockImplementation(async (url, init) => {
    const request = new Request(url, init);
    if (!request.url.includes("cognito-idp")) throw new Error(`Unexpected request: ${request.url}`);
    const operation = request.headers.get("x-amz-target")!.split(".")[1]!;
    const body = await request.json();
    calls.push({ operation, body });
    // Like a real network, slower than a render.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const handler = handlers[operation];
    const reply = typeof handler === "function" ? handler(body) : (handler ?? {});
    return reply instanceof Error
      ? Response.json({ __type: reply.name, message: reply.message }, { status: 400 })
      : Response.json(reply);
  });
  return calls;
}

/** Puts a session in storage the way Amplify 5, and so version 2.x, did. */
export function storeSession(session = tokens(), username = "yossi") {
  const prefix = "CognitoIdentityServiceProvider.client";
  localStorage.setItem(`${prefix}.LastAuthUser`, username);
  localStorage.setItem(`${prefix}.${username}.idToken`, session.IdToken);
  localStorage.setItem(`${prefix}.${username}.accessToken`, session.AccessToken);
  localStorage.setItem(`${prefix}.${username}.refreshToken`, session.RefreshToken);
  localStorage.setItem(`${prefix}.${username}.clockDrift`, "0");
  return session;
}

/** A new client for every test. */
export function reset(extra = {}) {
  vi.restoreAllMocks();
  localStorage.clear();
  ReactCognitoAuthConfig({ ...POOL, userPoolWebClientId: "other" });
  ReactCognitoAuthConfig({ ...POOL, idleTime: undefined, ...extra });
}
