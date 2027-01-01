import test from "node:test";
import assert from "node:assert/strict";
import { forwardGeminiPhoto, PHOTO_ANALYSIS, chatProviderFailure } from "../src/modules/live/diagnosticMedia";
test("two successive Gemini JPEGs request separate analyses, in order", () => {
  const frames: any[] = [];
  const provider = {sendRealtimeInput: (value: any) => frames.push(value)};
  assert.equal(forwardGeminiPhoto(provider, "/9j/AAAA", "image/jpeg"), true);
  assert.equal(forwardGeminiPhoto(provider, "/9j/BBBB", "image/jpeg"), true);
  assert.deepEqual(frames, [{video:{data:"/9j/AAAA",mimeType:"image/jpeg"}}, {text:PHOTO_ANALYSIS},
    {video:{data:"/9j/BBBB",mimeType:"image/jpeg"}}, {text:PHOTO_ANALYSIS}]);
});
test("bad media never reaches the provider; send failures cannot ack success", () => {
  const provider = {sendRealtimeInput: () => {throw Error("closed");}};
  for (const data of ["", "not base64", "AAAAAAA=", "/9j/" + "A".repeat(6_000_000)]) {
    assert.equal(forwardGeminiPhoto(provider, data, "image/jpeg"), false);
  }
  assert.equal(forwardGeminiPhoto(provider, "/9j/AAAA", "image/png"), false);
  assert.throws(() => forwardGeminiPhoto(provider, "/9j/AAAA", "image/jpeg"), /closed/);
});
test("provider quota is distinct from generic unavailability, without exposing upstream details", () => {
  assert.equal(chatProviderFailure({status:429,message:"secret"}).code,"AI_QUOTA");
  assert.equal(chatProviderFailure({message:"RESOURCE_EXHAUSTED secret"}).status,429);
  assert.equal(chatProviderFailure({status:503,message:"secret"}).status,503);
  assert.doesNotMatch(chatProviderFailure({message:"secret"}).message,/secret/);
});
