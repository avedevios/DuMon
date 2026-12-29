import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COOKIE_NAME,
  parseCookies,
  createSessionCookie,
  clearSessionCookie,
  getSessionUser,
} from "../../api/_auth.js";

describe("parseCookies", () => {
  it("returns empty object for missing/empty header", () => {
    assert.deepEqual(parseCookies(undefined), {});
    assert.deepEqual(parseCookies(""), {});
  });

  it("parses multiple cookies and decodes values", () => {
    const parsed = parseCookies("a=1; dumon_session=anton; malformed; b=hello%20world");
    assert.deepEqual(parsed, {
      a: "1",
      [COOKIE_NAME]: "anton",
      b: "hello world",
    });
  });
});

describe("session cookies", () => {
  it("roundtrips anton and nastya session cookies", () => {
    for (const id of ["anton", "nastya"]) {
      const setCookie = createSessionCookie(id);
      const cookiePair = setCookie.split(";")[0];
      assert.equal(cookiePair, `${COOKIE_NAME}=${id}`);
      assert.ok(setCookie.includes("HttpOnly"));
      assert.ok(setCookie.includes("SameSite=Lax"));
      assert.ok(setCookie.includes("Path=/"));

      const user = getSessionUser({ headers: { cookie: cookiePair } });
      assert.equal(user.id, id);
    }
  });

  it("returns null for missing cookie", () => {
    assert.equal(getSessionUser({ headers: {} }), null);
    assert.equal(getSessionUser({ headers: { cookie: "" } }), null);
  });

  it("rejects unknown user", () => {
    assert.equal(getSessionUser({ headers: { cookie: `${COOKIE_NAME}=ghost` } }), null);
  });

  it("clears cookie with Max-Age=0", () => {
    const cleared = clearSessionCookie();
    assert.ok(cleared.startsWith(`${COOKIE_NAME}=;`));
    assert.ok(cleared.includes("Max-Age=0"));
  });
});
