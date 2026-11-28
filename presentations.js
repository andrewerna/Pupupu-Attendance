import { PDFDocument } from "pdf-lib";
import { mkdtemp, writeFile, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fail } from "./attendance.js";

const run = promisify(execFile);
const limit = 12 * 1024 * 1024;

async function convertPptx(input) {
  const dir = await mkdtemp(join(tmpdir(), "pupupu-slides-"));
  try {
    const source = join(dir, "slides.pptx");
    await writeFile(source, input);
    await run(
      process.env.PYTHON_BIN || "python3",
      [fileURLToPath(new URL("./validate_pptx.py", import.meta.url)), source],
      { timeout: 10000 },
    );
    await run(
      process.env.SOFFICE_BIN || "soffice",
      [
        "-env:UserInstallation=" + pathToFileURL(join(dir, "profile")).href,
        "--headless",
        "--norestore",
        "--convert-to",
        "pdf:impress_pdf_Export",
        "--outdir",
        dir,
        source,
      ],
      { cwd: dir, timeout: 45000, killSignal: "SIGKILL" },
    );
    const output = join(dir, "slides.pdf");
    if ((await stat(output)).size > limit * 3) fail("Deck too large");
    return await readFile(output);
  } catch (e) {
    if (e.status) throw e;
    if (e.code === "ENOENT" && e.syscall?.includes("spawn"))
      fail("PPTX converter unavailable");
    fail("Invalid or unsafe presentation");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function readPresentation(req, name) {
  if (
    typeof name !== "string" ||
    name.length > 220 ||
    /[\\/\x00-\x1f]/.test(name) ||
    !/\.(pdf|pptx)$/i.test(name)
  )
    fail("Unsupported presentation");
  if (req.headers["content-type"] !== "application/octet-stream")
    fail("Unsupported presentation");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail("Deck too large", 413);
    chunks.push(chunk);
  }
  let pdf = Buffer.concat(chunks);
  if (/\.pptx$/i.test(name)) pdf = await convertPptx(pdf);
  try {
    if (!pdf.subarray(0, 5).equals(Buffer.from("%PDF-")))
      fail("Invalid or unsafe presentation");
    const doc = await PDFDocument.load(pdf, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    const count = doc.getPageCount();
    if (count < 1 || count > 150) fail("Invalid slide count");
    return { pdf, meta: { name, count } };
  } catch (e) {
    if (e.status) throw e;
    fail("Invalid or unsafe presentation");
  }
}
