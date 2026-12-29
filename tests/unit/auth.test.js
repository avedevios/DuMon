import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  COOKIE_NAME,
  parseCookies,
  createSessionCookie,
  clearSessionCookie,
  getSessionUser,
} from "../../api/_auth.js";

const origSecret = process.env.SESSION_SECRET;

beforeEach(() => {
  process.env.SESSION_SECRET = "unit-test-secret-value";
});

afterEach(() => {
  if (origSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = origSecret;
});

describe("parseCookies", () => {
  it("returns empty object for missing/empty header", () => {
    assert.deepEqual(parseCookies(undefined), {});
    assert.deepEqual(parseCookies(""), {});
  });

  it("parses multiple cookies and decodes values", () => {
    const parsed = parseCookies("a=1; dumon_session=anton.abc%2Bdef%3D; malformed; b=hello%20world");
    assert.deepEqual(parsed, {
      a: "1",
      [COOKIE_NAME]: "anton.abc+def=",
      b: "hello world",
    });
  });
});

describe("session cookies", () => {
  it("roundtrips anton and nastya session cookies", () => {
    for (const id of ["anton", "nastya"]) {
      const setCookie = createSessionCookie(id);
      const cookiePair = setCookie.split(";")[0];
      assert.ok(setCookie.includes("HttpOnly"));
      assert.ok(setCookie.includes("SameSite=Lax"));
      assert.ok(setCookie.includes("Path=/"));

      const user = getSessionUser({ headers: { cookie: cookiePair } });
      assert.equal(user.id, id);
    }
  });

  it("rejects tampered signature", () => {
    const cookiePair = createSessionCookie("anton").split(";")[0];
    const tampered = cookiePair.replace("anton.", "nastya.");
    assert.equal(getSessionUser({ headers: { cookie: tampered } }), null);
  });

  it("rejects unknown user even with valid format", () => {
    const cookiePair = `${COOKIE_NAME}=ghost.invalidsig`;
    assert.equal(getSessionUser({ headers: { cookie: cookiePair } }), null);
  });

  it("returns null when SESSION_SECRET is missing", () => {
    const cookiePair = createSessionCookie("anton").split(";")[0];
    delete process.env.SESSION_SECRET;
    assert.equal(getSessionUser({ headers: { cookie: cookiePair } }), null);
    assert.throws(() => createSessionCookie("anton"), /Missing SESSION_SECRET/);
  });

  it("clears cookie with Max-Age=0", () => {
    const cleared = clearSessionCookie();
    assert.ok(cleared.startsWith(`${COOKIE_NAME}=;`));
    assert.ok(cleared.includes("Max-Age=0"));
  });
});
