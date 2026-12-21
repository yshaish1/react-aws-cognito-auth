import { version } from "react";
import { expect, test } from "vitest";

declare const __REACT__: string;

test("runs on the intended React version", () => {
  expect(version.split(".")[0]).toBe(__REACT__);
});
