// <DOCUMENT filename="logics/processors/LocalFileUploader.ts">
import * as fs from "fs";
import * as path from "path";
import { Context } from "moleculer";

export class LocalFileUploader {
    private uploadDir: string;
    private logger: any;
    private baseUrl: string;

    public constructor(context: Context) {
        this.logger = context.broker.logger;
        this.uploadDir = process.env.EXPORT_STORAGE_PATH || path.join(process.cwd(), "storage", "exports");
        this.baseUrl = process.env.EXPORT_FILE_BASE_URL || "";

        // Ensure root directory exists
        if (!fs.existsSync(this.uploadDir)) {
            this.logger.info(`Creating export storage directory: ${this.uploadDir}`);
            fs.mkdirSync(this.uploadDir, { recursive: true });
        }
    }

    public async uploadFile(filePath: string, jobId: string, fileName: string): Promise<string> {
        const currentDate = new Date();
        const yearFolder = currentDate.getFullYear().toString();
        const monthFolder = (currentDate.getMonth() + 1).toString();

        const sanitizedFileName = path.basename(fileName);
        if (sanitizedFileName !== fileName) {
            this.logger.warn(`Job ${jobId}: Detected possible path traversal attempt: ${fileName}`);
            throw new Error("Invalid file name.");
        }

        const timeStamp = currentDate.getTime();
        const finalFileName = `${timeStamp}-${sanitizedFileName}`;

        const folderSave = path.join(this.uploadDir, yearFolder, monthFolder);
        const finalFilePath = path.join(folderSave, finalFileName);

        this.logger.info(`Job ${jobId}: Moving file from ${filePath} to ${finalFilePath}`);

        try {
            // Dùng promises để tạo thư mục
            if (!fs.existsSync(folderSave)) {
                await fs.promises.mkdir(folderSave, { recursive: true });
            }

            if (fs.existsSync(finalFilePath)) {
                throw new Error("File already exists at target location.");
            }

            // --- TỐI ƯU: Dùng Async Copy ---
            await fs.promises.copyFile(filePath, finalFilePath);
            await fs.promises.unlink(filePath); // Xóa file gốc sau khi copy

            const stats = await fs.promises.stat(finalFilePath);
            // -------------------------------

            const fileSizeMB = stats.size / (1024 * 1024);
            this.logger.info(`Job ${jobId}: File saved successfully. Size: ${fileSizeMB.toFixed(2)}MB, Path: ${finalFilePath}`);

            if (this.baseUrl) {
                return `${this.baseUrl}/${finalFileName}`;
            }

            return finalFileName;

        } catch (err: any) {
            this.logger.error(`Job ${jobId}: Failed to save file: ${err.message}`);

            if (fs.existsSync(filePath)) {
                try { await fs.promises.unlink(filePath); } catch (e) {
                    this.logger.error(`Job ${jobId}: Failed to delete temp file: ${err.message}`);
                }
            }

            throw err;
        }
    }
}
