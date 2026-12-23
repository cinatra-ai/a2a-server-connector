/**
 * Security proof, by behaviour: adding and removing an A2A connection run
 * behind the host's manage guard.
 *
 * The two server actions are not exported: they are the `action` of the two
 * forms that the setup page renders. The test takes them from the element tree
 * `A2AServerConnectorPageImpl` returns (the form that carries the field
 * `baseUrl`, and the form that carries the field `connectionId`) and calls
 * them. The guard is the REAL `requireExtensionAction` of the extension SDK
 * with a recording guard bound to its host slot. The connection provider, the
 * network and the redirect record their calls. For each action:
 *   - the guard denies: the action rejects with the guard's error and the guard
 *     call is the only recorded call (so the guard also comes first and is
 *     awaited);
 *   - no guard is bound: the action rejects and nothing is called;
 *   - the guard allows: it was asked for "manage" on this package, once and
 *     first, and the write IS reached (so the two denials prove something).
 *
 * Where it runs: this repository's own CI skips its tests (it declares host
 * packages as optional peers), and the host's extension suites run them at the
 * commit the host pins.
 */
import {
  type A2AConnectionProvider,
  _resetA2AConnectionProviderForTests,
  _resetExtensionActionGuardForTests,
  setA2AConnectionProvider,
  setExtensionActionGuard,
} from "@cinatra-ai/sdk-extensions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PACKAGE_NAME = "@cinatra-ai/a2a-server-connector";
const DENIED = "denied by the host guard";

/** Every call on a port, in order. */
const { calls, REDIRECT } = vi.hoisted(() => ({
  calls: [] as Array<{ port: string; args: unknown[] }>,
  REDIRECT: "test redirect",
}));

vi.mock("server-only", () => ({}));
// Next's redirect ends an action by throwing.
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => {
    calls.push({ port: "redirect", args });
    throw new Error(REDIRECT);
  },
}));

import { A2AServerConnectorPageImpl } from "../a2a-server-setup-impl";

type ServerAction = (formData: FormData) => Promise<void>;
type Element = { type: unknown; props: Record<string, unknown> };

/** Every React element inside a node, wherever a prop carries it. */
function elementsIn(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elementsIn);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...Object.values(element.props).flatMap(elementsIn)];
}

/** The action of the one rendered form that carries the named field. */
async function actionOfFormWith(field: string): Promise<ServerAction> {
  const page = await A2AServerConnectorPageImpl({
    ctx: { nango: { listConnectionRecords: async () => [{ connectionId: "peer-1" }] } },
  } as unknown as Parameters<typeof A2AServerConnectorPageImpl>[0]);
  const forms = elementsIn(page).filter(
    (element) =>
      element.type === "form" &&
      elementsIn(element.props.children).some((child) => child.props.name === field),
  );
  expect(forms, `one form carries the field "${field}"`).toHaveLength(1);
  return forms[0]!.props.action as ServerAction;
}

function bindGuard(answer: "allows" | "denies") {
  setExtensionActionGuard(async (...args) => {
    calls.push({ port: "guard", args });
    // Settles on a later tick, so an action that does not await it goes on.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (answer === "denies") throw new Error(DENIED);
  });
}

beforeEach(() => {
  calls.length = 0;
  _resetExtensionActionGuardForTests();
  const record =
    (port: string, answer?: unknown) =>
    async (...args: unknown[]) => {
      calls.push({ port, args });
      return answer;
    };
  setA2AConnectionProvider({
    providerConfigKeyFor: (...args: unknown[]) => {
      calls.push({ port: "providerConfigKeyFor", args });
      return "a2a-config";
    },
    importConnection: record("importConnection", {}),
    saveConnectionRecord: record("saveConnectionRecord"),
    deleteConnection: record("deleteConnection"),
    removeConnectionRecord: record("removeConnectionRecord"),
    upsertExternalAgentTemplate: record("upsertExternalAgentTemplate"),
    deleteExternalAgentTemplatesByConnectorSlug: record("deleteExternalAgentTemplatesByConnectorSlug"),
  } as unknown as A2AConnectionProvider);
  vi.stubGlobal("fetch", async (...args: unknown[]) => {
    calls.push({ port: "network", args });
    return new Response("{}", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  _resetExtensionActionGuardForTests();
  _resetA2AConnectionProviderForTests();
});

const WRITE_ACTIONS = [
  {
    name: "adding a connection",
    field: "baseUrl",
    input: { baseUrl: "https://peer.example.com", apiKey: "secret" },
    writes: ["importConnection", "upsertExternalAgentTemplate"],
  },
  {
    name: "removing a connection",
    field: "connectionId",
    input: { connectionId: "peer-1" },
    writes: [
      "deleteConnection",
      "removeConnectionRecord",
      "deleteExternalAgentTemplatesByConnectorSlug",
    ],
  },
];

describe.each(WRITE_ACTIONS)("$name runs behind the host's manage guard", ({ field, input, writes }) => {
  const formData = new FormData();
  for (const [name, value] of Object.entries(input)) formData.set(name, value);

  it("rejects with the guard's error and touches nothing when the guard denies", async () => {
    const action = await actionOfFormWith(field);
    bindGuard("denies");
    await expect(action(formData)).rejects.toThrow(DENIED);
    expect(calls).toEqual([{ port: "guard", args: [PACKAGE_NAME, "manage"] }]);
  });

  it("fails closed and touches nothing when the host bound no guard", async () => {
    const action = await actionOfFormWith(field);
    await expect(action(formData)).rejects.toThrow(/guard/);
    expect(calls).toEqual([]);
  });

  it("reaches the write once the guard allows manage on this package", async () => {
    const action = await actionOfFormWith(field);
    bindGuard("allows");
    await expect(action(formData)).rejects.toThrow(REDIRECT);
    expect(calls[0]).toEqual({ port: "guard", args: [PACKAGE_NAME, "manage"] });
    expect(calls.filter((call) => call.port === "guard")).toHaveLength(1);
    expect(calls.map((call) => call.port)).toEqual(expect.arrayContaining(writes));
  });
});
