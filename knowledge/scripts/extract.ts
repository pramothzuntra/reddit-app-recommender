
import fs from "node:fs";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";

const sourceDir = path.join(process.cwd(), "source");
const outputDir = path.join(process.cwd(), "extracted");

async function extractText(filePath: string): Promise<string> {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === ".pdf") {
    const parser = new PDFParse({
      data: new Uint8Array(fs.readFileSync(filePath)),
    });

    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy();
    }
  }

  if (extension === ".docx") {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }

  if (extension === ".md") {
    return fs.readFileSync(filePath, "utf-8");
  }

  throw new Error(`Unsupported file type: ${extension}`);
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });

  const files = fs.readdirSync(sourceDir);
  const supportedFiles = files.filter(file =>
    [".pdf", ".docx", ".md"].includes(path.extname(file).toLowerCase())
  );

  if (supportedFiles.length === 0) {
    console.warn("No supported documents found in source folder.");
    return;
  }

  for (const file of supportedFiles) {
    const filePath = path.join(sourceDir, file);

    try {
      const text = await extractText(filePath);

      if (text.trim().length < 50) {
        console.warn(`Warning: Very little text extracted from ${file}`);
        continue;
      }

      const outputFile = path.join(
        outputDir,
        `${path.parse(file).name}.txt`
      );

      fs.writeFileSync(outputFile, text, "utf-8");

      console.log(`Extracted ${file}: ${text.length} characters`);
    } catch (error) {
      console.error(`Failed to extract ${file}:`, error);
    }
  }
}

main();
