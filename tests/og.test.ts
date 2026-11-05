import assert from "node:assert/strict";
import test from "node:test";
import { ImageResponse } from "@vercel/og";
import { createElement } from "react";

test("renders an Open Graph PNG with the installed Node bundle and WASM", async () => {
  const response = new ImageResponse(
    createElement("div", { style: { display: "flex" } }, "Ben Gubler"),
    { width: 1200, height: 630 },
  );
  const image = Buffer.from(await response.arrayBuffer());

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.deepEqual(
    image.subarray(0, 8),
    Buffer.from("89504e470d0a1a0a", "hex"),
  );
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
});
