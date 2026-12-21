import { expect, test } from "vitest";
import { z } from "zod";
import { declareOperation } from "@sharadox/work-web-library/work-operation";

test("an operation is declared as it is", async () => {
  const operation = declareOperation({
    name: "echo-read",
    way: "read",
    description: "Answers what it is given.",
    input: z.object({ text: z.string() }),
    output: z.object({ text: z.string() }),
    run: (_database, input) => Promise.resolve(input),
  });
  expect(operation.name).toBe("echo-read");
  expect(await operation.run(undefined as never, { text: "olá" })).toEqual({ text: "olá" });
});
