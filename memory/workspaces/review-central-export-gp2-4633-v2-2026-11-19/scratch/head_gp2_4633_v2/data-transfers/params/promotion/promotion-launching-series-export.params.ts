import { IsDateString, IsNotEmpty, IsOptional, IsString, IsNumber } from "class-validator";

export class PromotionLaunchingSeriesExportParams {
    @IsOptional()
    @IsString()
    public promotionlaunchingSeriesCode?: string;

    @IsOptional()
    @IsString()
    public promotionlaunchingSeriesName?: string;

    @IsOptional()
    @IsString()
    public available?: string;

    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    public sortBy?: string;

    @IsOptional()
    @IsString()
    public sortType?: string;
}
