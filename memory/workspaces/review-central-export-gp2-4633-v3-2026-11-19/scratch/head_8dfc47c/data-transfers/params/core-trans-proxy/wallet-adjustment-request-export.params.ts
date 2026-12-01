import { IsDateString, IsNotEmpty, IsOptional, IsString } from "class-validator";

export class WalletAdjustmentRequestExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public transId?: string;

    @IsOptional()
    @IsString()
    public walletType?: string;

    @IsOptional()
    @IsString()
    public approvalStatus?: string;

    @IsOptional()
    @IsString()
    public transStatus?: string;

    @IsOptional()
    @IsString()
    public requestId?: string;

    @IsOptional()
    @IsString()
    public currency?: string;
}
