import { describe, expect, it } from "vitest";
import {
  builtInAgentNames,
  builtInHookNames,
  builtInMcpServerNames,
  builtInToolNames,
} from "../src/index.js";

describe("the enable namespace", () => {
  it("gives every built-in optional kind distinct identifiers", () => {
    // `enable` is a flat list, unlike `exclude`: a name shared by two kinds would switch on both.
    const names = [
      ...builtInMcpServerNames,
      ...builtInToolNames,
      ...builtInHookNames,
      ...builtInAgentNames,
    ];

    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });
});
