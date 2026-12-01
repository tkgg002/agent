// <DOCUMENT filename="logics/processors/FileGenerator.ts">
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { LoggerInstance } from "moleculer";
import ExcelJS from "exceljs";

export class FileGenerator {
  private tempFilePath: string;
  private writeStream: fs.WriteStream;
  private logger: LoggerInstance;
  private workbookWriter: ExcelJS.stream.xlsx.WorkbookWriter;
  private worksheet: ExcelJS.Worksheet;

  private streamFinishedPromise: Promise<void>;

  public constructor(jobId: string, sheetName: string, headers: string[], logger: LoggerInstance) {
    this.logger = logger;
    const tempDir = os.tmpdir();

    const unsafeCharsRegex = /[^a-zA-Z0-9-_]/g;
    let sanitizedJobId = jobId.replace(unsafeCharsRegex, "");
    if (!sanitizedJobId) { sanitizedJobId = `unknown-job-${Date.now()}`; }

    this.tempFilePath = path.join(tempDir, `${sanitizedJobId}.xlsx`);
    this.logger.info(`Job ${jobId}: Initializing temp file at ${this.tempFilePath}`);

    this.writeStream = fs.createWriteStream(this.tempFilePath);

    this.streamFinishedPromise = new Promise((resolve, reject) => {
      this.writeStream.on("finish", () => {
        resolve();
      });
      this.writeStream.on("error", err => {
        this.logger.error(`[FileGenerator] Stream error for ${this.tempFilePath}`, err);
        reject(err);
      });
    });

    this.workbookWriter = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: this.writeStream,
      useStyles: true,
      useSharedStrings: false
    });

    this.worksheet = this.workbookWriter.addWorksheet(sheetName || "ExportData");

    const columns = headers.map((header, index) => ({
      header,
      key: `col${index}`
    }));
    this.worksheet.columns = columns;
  }

  public writeRows(rows: any[][]): void {
    if (!rows || rows.length === 0) {return;}
    for (const row of rows) {
      this.worksheet.addRow(row).commit();
    }
  }

  public async finalize(): Promise<string> {
    this.logger.info(`Finalizing file: ${this.tempFilePath}`);

    await this.worksheet.commit();

    await this.workbookWriter.commit();

    await this.streamFinishedPromise;

    this.logger.info(`Temp file finished writing: ${this.tempFilePath}`);
    return this.tempFilePath;
  }

  public async closeStream(isEmpty: boolean = true): Promise<void> {
    if (isEmpty) {
      this.logger.warn(`Closing stream manually for empty file: ${this.tempFilePath}`);
      await this.workbookWriter.commit();
      await this.streamFinishedPromise;
    }
  }

  public async cleanup(): Promise<void> {
    try {
      if (this.writeStream && !this.writeStream.destroyed) {
        this.writeStream.destroy();
      }

      if (fs.existsSync(this.tempFilePath)) {
        await fs.promises.unlink(this.tempFilePath);
        this.logger.info(`Cleaned up temp file: ${this.tempFilePath}`);
      }
    } catch (err: any) {
      this.logger.warn(`Failed to cleanup temp file ${this.tempFilePath}:`, err.message);
    }
  }
}
