import { test } from "node:test";
import assert from "node:assert/strict";
import { hpWebQuestionChoice } from "../src/modules/vehicle/hpwebQuestionChoice";

test("question picks only a unique recognized live HP-Web control", () => {
  const diagram = { kind: "system", text: "Schémas électriques" };
  const other = { kind: "system", text: "Emplacements" };
  assert.equal(hpWebQuestionChoice("Schémas électriques", [diagram, other]), diagram);
  assert.equal(hpWebQuestionChoice("Emplacement des composants", [other, diagram]), other);
  assert.equal(hpWebQuestionChoice("Entretien", [diagram, other]), undefined);
  assert.equal(hpWebQuestionChoice("Schémas électriques", [diagram, diagram]), undefined);
});

test("questions cannot auto-confirm an engine or equipment", () => {
  assert.equal(hpWebQuestionChoice("Schémas électriques", [
    { kind: "equipment", text: "Schémas électriques" },
    { kind: "motor", text: "Schémas électriques" },
    { kind: "continue", text: "Schémas électriques" },
  ]), undefined);
});
