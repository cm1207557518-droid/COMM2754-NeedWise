import { relative } from "node:path";

// A small reporter for tools that need structured Node test results.
export default async function* report(events) {
  for await (const event of events) {
    if (["test:stdout", "test:stderr"].includes(event.type)) {
      yield event.data.message;
    }
    if (!["test:pass", "test:fail"].includes(event.type)) continue;
    const data = event.data;
    yield "UT_CASE " + JSON.stringify({
      file: data.file ? relative(process.cwd(), data.file) : "",
      name: data.name,
      status: event.type === "test:pass" ? "pass" : "fail",
      reason: data.details?.error?.message || "",
    }) + "\n";
  }
}
