import { expect, test } from "vitest";
import { z } from "zod";
import { createOperationContext } from "@sharadox/work-web-library/operation-context";
import { declareOperation } from "@sharadox/work-web-library/work-operation";

test("an operation is declared as it is", async () => {
  const operation = declareOperation({
    name: "echo-read",
    way: "read",
    description: "Answers what it is given.",
    input: z.object({ text: z.string() }),
    output: z.object({ text: z.string() }),
    run: (_database, input, context) => Promise.resolve({ text: `${input.text} ${context.accountId ?? "nobody"}` }),
  });
  expect(operation.name).toBe("echo-read");
  expect(await operation.run(undefined as never, { text: "olá" }, createOperationContext())).toEqual({
    text: "olá nobody",
  });
});
