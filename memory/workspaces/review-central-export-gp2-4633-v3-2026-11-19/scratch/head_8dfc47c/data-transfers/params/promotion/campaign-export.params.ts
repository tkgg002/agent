import { IsDateString, IsNotEmpty, IsOptional, IsString, IsNumber } from "class-validator";

export class CampaignExportParams {
    @IsOptional()
    @IsString()
    public campaignCode?: string;

    @IsOptional()
    @IsString()
    public campaignName?: string;

    @IsOptional()
    @IsString()
    public available?: string;

    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;
}
